import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

import {
  assessFreshnessLocks,
  batchGetBlobShas,
  buildChangeTimeline,
  captureFreshnessLock,
  classifyProjectType,
  computeFreshnessLock,
  detectFileChanges,
  deriveRepoStructure,
  extractFileSymbols,
  getGitDiff,
  getGitStatus,
  getFileBlobSha,
  parsePorcelain,
  readLiveFile,
  resolveWorkspacePath,
  scanImportGraph
} from "../scripts/live-repo-engine.mjs";
import { extractLitBlobShas } from "../scripts/anti-rot-engine.mjs";
import { createTempWorkspace, createTempGitWorkspace, ISOLATED_GIT_ENV, withEnv } from "./helpers.mjs";

// ---------------------------------------------------------------------------
// Helpers
//
// Every case runs inside a disposable temp directory. No test touches the real
// repository, the user's git config (GIT_CONFIG_* point at a missing file) or
// the user's home directory. Git-dependent cases are skipped when the git
// binary is unavailable so the suite stays runnable on bare CI images.
// ---------------------------------------------------------------------------

const HEX_SHA = /^[0-9a-f]{40}$/;

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

const GIT_STATUS_CODE_RE = /^(?:[ MTADRCU][ MTADRCU]|\?\?)$/;

function assertNoPhantomEntries(root, files) {
  assert.ok(Array.isArray(files), "files must be an array");
  for (const entry of files) {
    assert.ok(
      GIT_STATUS_CODE_RE.test(entry.xy),
      `xy code must match whitelist, got: ${JSON.stringify(entry.xy)}`
    );
    assert.equal(typeof entry.relPath, "string");
    assert.ok(
      entry.relPath.length > 0 && !entry.relPath.includes("\0"),
      `relPath must be non-empty and NUL-free: ${JSON.stringify(entry.relPath)}`
    );
    const isRenameOrCopy =
      entry.xy[0] === "R" || entry.xy[0] === "C" || entry.xy[1] === "R" || entry.xy[1] === "C";
    if (isRenameOrCopy) {
      assert.equal(typeof entry.origPath, "string", `origPath must be present for rename/copy ${entry.xy}`);
      assert.ok(
        entry.origPath.length > 0 && !entry.origPath.includes("\0"),
        `origPath must be non-empty and NUL-free: ${JSON.stringify(entry.origPath)}`
      );
    } else {
      assert.equal(entry.origPath, undefined, `unexpected origPath for non-rename/copy ${entry.xy}`);
    }
    if (!entry.xy.includes("D")) {
      assert.ok(
        existsSync(join(root, entry.relPath)),
        `non-deleted path must exist on disk: ${entry.relPath}`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// getGitStatus
// ---------------------------------------------------------------------------

describe("live-repo-engine getGitStatus", () => {
  it("returns null outside a git repository", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-nogit-" });
    try {
      assert.equal(getGitStatus(workspace.root), null);
    } finally {
      workspace.cleanup();
    }
  });

  it("reports a clean committed tree with no pending changes", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.js": "export const app = 1;\n" } });
    try {
      const status = getGitStatus(repo.root);
      assert.notEqual(status, null);
      assert.equal(status.branch, "main");
      assert.deepEqual(status.files, []);
      assert.equal(status.ahead, 0);
      assert.equal(status.behind, 0);
      assert.equal(typeof status.porcelain, "string");
    } finally {
      repo.cleanup();
    }
  });

  it("splits modified and untracked entries and honors includeUntracked", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.js": "export const app = 1;\n" } });
    try {
      repo.write("src/app.js", "export const app = 2;\n");
      repo.write("src/scratch.txt", "new\n");

      const withUntracked = getGitStatus(repo.root);
      const paths = withUntracked.files.map((entry) => entry.relPath).sort();
      assert.deepEqual(paths, ["src/app.js", "src/scratch.txt"]);
      const modified = withUntracked.files.find((entry) => entry.relPath === "src/app.js");
      const untracked = withUntracked.files.find((entry) => entry.relPath === "src/scratch.txt");
      assert.equal(modified.xy, " M");
      assert.equal(untracked.xy, "??");

      const trackedOnly = getGitStatus(repo.root, { includeUntracked: false });
      assert.deepEqual(trackedOnly.files.map((entry) => entry.relPath), ["src/app.js"]);
    } finally {
      repo.cleanup();
    }
  });

  it("reports the real branch name for an unborn repository", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ branch: "feature/unborn", commit: false });
    try {
      repo.write("only.txt", "content\n");
      const status = getGitStatus(repo.root);
      assert.notEqual(status, null, "an unborn repository must still report status");
      assert.equal(status.branch, "feature/unborn", "unborn HEAD must report its real branch name");
      assert.deepEqual(status.files.map((entry) => entry.relPath), ["only.txt"]);
      assert.equal(status.ahead, 0);
      assert.equal(status.behind, 0);
    } finally {
      repo.cleanup();
    }
  });

  it("exposes at least one entry per changed path when a rename is staged", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/old.js": "export const x = 1;\n" } });
    try {
      assert.equal(repo.git(["mv", "src/old.js", "src/new.js"]).status, 0);
      const files = getGitStatus(repo.root).files;
      const strings = files.map((entry) => entry.relPath);
      assert.ok(
        strings.includes("src/new.js") || strings.includes("src/old.js"),
        `rename must surface the involved path, got ${JSON.stringify(files)}`
      );
      for (const entry of files) {
        assert.equal(typeof entry.xy, "string");
        assert.equal(entry.xy.length, 2, `status code must stay two characters, got ${entry.xy}`);
        assert.equal(typeof entry.relPath, "string");
        assert.ok(!entry.relPath.includes("\0"), "NUL separators must not leak into paths");
      }
    } finally {
      repo.cleanup();
    }
  });

  it("maps a staged rename to one entry with the new path first and no phantom entry", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "old.txt": "1\n" } });
    try {
      repo.write("new.txt", "1\n");
      assert.equal(repo.git(["rm", "-q", "--cached", "old.txt"]).status, 0);
      assert.equal(repo.git(["add", "new.txt"]).status, 0);
      const files = getGitStatus(repo.root).files;
      assert.equal(files.length, 1, `expected one rename entry, got ${JSON.stringify(files)}`);
      assert.equal(files[0].relPath, "new.txt");
      assert.equal(files[0].origPath, "old.txt");
      assertNoPhantomEntries(repo.root, files);
    } finally {
      repo.cleanup();
    }
  });

  it("parses renames and copies with spaces, leading spaces and non-ASCII names as single verbatim entries", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({
      files: {
        "my old name.txt": "content 1\n",
        " lead.txt": "content 2\n",
        "héllo-日本語.txt": "content 3\n"
      }
    });
    try {
      assert.equal(repo.git(["mv", "my old name.txt", "my new name.txt"]).status, 0);
      assert.equal(repo.git(["mv", " lead.txt", " lead rename.txt"]).status, 0);
      assert.equal(repo.git(["mv", "héllo-日本語.txt", "héllo-日本語-new.txt"]).status, 0);
      repo.write("sp ace & x.txt", "untracked 1\n");
      repo.write("ünïcödé untracked.txt", "untracked 2\n");

      const status = getGitStatus(repo.root);
      assert.notEqual(status, null);
      assert.equal(status.errorCode, null);
      assert.equal(status.files.length, 5);

      const rename1 = status.files.find((f) => f.relPath === "my new name.txt");
      assert.ok(rename1);
      assert.equal(rename1.origPath, "my old name.txt");
      assert.equal(rename1.xy, "R ");

      const rename2 = status.files.find((f) => f.relPath === " lead rename.txt");
      assert.ok(rename2);
      assert.equal(rename2.origPath, " lead.txt");
      assert.equal(rename2.xy, "R ");

      const rename3 = status.files.find((f) => f.relPath === "héllo-日本語-new.txt");
      assert.ok(rename3);
      assert.equal(rename3.origPath, "héllo-日本語.txt");
      assert.equal(rename3.xy, "R ");

      const untracked1 = status.files.find((f) => f.relPath === "sp ace & x.txt");
      assert.ok(untracked1);
      assert.equal(untracked1.xy, "??");

      const untracked2 = status.files.find((f) => f.relPath === "ünïcödé untracked.txt");
      assert.ok(untracked2);
      assert.equal(untracked2.xy, "??");

      assertNoPhantomEntries(repo.root, status.files);
    } finally {
      repo.cleanup();
    }
  });

  it("never re-emits a rename or copy origin as an entry, even when it looks like a status record", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({
      files: {
        "M  x": "content 1\n",
        "UU y": "content 2\n"
      }
    });
    try {
      assert.equal(repo.git(["mv", "M  x", "x_renamed.txt"]).status, 0);
      assert.equal(repo.git(["mv", "UU y", "y_renamed.txt"]).status, 0);

      const status = getGitStatus(repo.root);
      assert.notEqual(status, null);
      assert.equal(status.errorCode, null);
      assert.equal(status.files.length, 2);

      const xEntry = status.files.find((f) => f.relPath === "x_renamed.txt");
      assert.ok(xEntry);
      assert.equal(xEntry.origPath, "M  x");
      assert.equal(xEntry.xy, "R ");

      const yEntry = status.files.find((f) => f.relPath === "y_renamed.txt");
      assert.ok(yEntry);
      assert.equal(yEntry.origPath, "UU y");
      assert.equal(yEntry.xy, "R ");

      assert.equal(status.files.some((f) => f.xy === "M " || f.xy === "UU"), false);
      assertNoPhantomEntries(repo.root, status.files);
    } finally {
      repo.cleanup();
    }
  });

  it("consumes staged-copy, worktree-side rename and worktree-side copy records", { skip: needsGit }, () => {
    // 1. Staged copy
    const repoCopy = createTempGitWorkspace({ files: { "orig.txt": "copy content\n" } });
    try {
      assert.equal(repoCopy.git(["config", "status.renames", "copies"]).status, 0);
      repoCopy.write("copy.txt", "copy content\n");
      repoCopy.write("orig.txt", "copy content modified\n");
      assert.equal(repoCopy.git(["add", "orig.txt", "copy.txt"]).status, 0);

      const copyStatus = getGitStatus(repoCopy.root);
      assert.notEqual(copyStatus, null);
      const copyEntry = copyStatus.files.find((f) => f.relPath === "copy.txt");
      assert.ok(copyEntry, "staged copy must be surfaced");
      assert.equal(copyEntry.xy, "C ");
      assert.equal(copyEntry.origPath, "orig.txt");
      assertNoPhantomEntries(repoCopy.root, copyStatus.files);
    } finally {
      repoCopy.cleanup();
    }

    // 2. Worktree-side rename
    const repoWorktreeRename = createTempGitWorkspace({ files: { "old.txt": "rename content\n" } });
    try {
      rmSync(join(repoWorktreeRename.root, "old.txt"));
      repoWorktreeRename.write("new.txt", "rename content\n");
      assert.equal(repoWorktreeRename.git(["add", "-N", "new.txt"]).status, 0);

      const wtStatus = getGitStatus(repoWorktreeRename.root);
      assert.notEqual(wtStatus, null);
      const wtEntry = wtStatus.files.find((f) => f.relPath === "new.txt");
      assert.ok(wtEntry, "worktree-side rename must be surfaced");
      assert.equal(wtEntry.xy, " R");
      assert.equal(wtEntry.origPath, "old.txt");
      assertNoPhantomEntries(repoWorktreeRename.root, wtStatus.files);
    } finally {
      repoWorktreeRename.cleanup();
    }

    // 3. Worktree-side copy
    const repoWorktreeCopy = createTempGitWorkspace({ files: { "orig.txt": "base content\n" } });
    try {
      assert.equal(repoWorktreeCopy.git(["config", "status.renames", "copies"]).status, 0);
      repoWorktreeCopy.write("copy.txt", "base content\n");
      assert.equal(repoWorktreeCopy.git(["add", "-N", "copy.txt"]).status, 0);
      repoWorktreeCopy.write("orig.txt", "base content edited\n");

      const wtCopyStatus = getGitStatus(repoWorktreeCopy.root);
      assert.notEqual(wtCopyStatus, null);
      const wtCopyEntry = wtCopyStatus.files.find((f) => f.relPath === "copy.txt");
      assert.ok(wtCopyEntry, "worktree-side copy must be surfaced");
      assert.equal(wtCopyEntry.xy, " C");
      assert.equal(wtCopyEntry.origPath, "orig.txt");
      assertNoPhantomEntries(repoWorktreeCopy.root, wtCopyStatus.files);
    } finally {
      repoWorktreeCopy.cleanup();
    }
  });

  it("reports HEAD for a detached HEAD and keeps ahead/behind against the upstream", { skip: needsGit }, () => {
    const upstreamRepo = createTempGitWorkspace({
      files: { "shared.txt": "v1\n" }
    });
    const localRepo = createTempGitWorkspace({ commit: false });
    try {
      assert.equal(localRepo.git(["remote", "add", "origin", upstreamRepo.root]).status, 0);
      assert.equal(localRepo.git(["fetch", "origin"]).status, 0);
      assert.equal(localRepo.git(["checkout", "-B", "main", "origin/main"]).status, 0);

      // In sync: ahead 0, behind 0
      let status = getGitStatus(localRepo.root);
      assert.notEqual(status, null);
      assert.equal(status.branch, "main");
      assert.equal(status.ahead, 0);
      assert.equal(status.behind, 0);

      // Ahead by 1
      localRepo.write("shared.txt", "v2 local\n");
      assert.equal(localRepo.git(["commit", "-am", "local ahead"]).status, 0);
      status = getGitStatus(localRepo.root);
      assert.equal(status.ahead, 1);
      assert.equal(status.behind, 0);

      // Upstream adds another commit, local resets behind
      upstreamRepo.write("shared.txt", "v2 remote\n");
      assert.equal(upstreamRepo.git(["commit", "-am", "remote ahead"]).status, 0);
      assert.equal(localRepo.git(["fetch", "origin"]).status, 0);
      assert.equal(localRepo.git(["reset", "--hard", "origin/main~1"]).status, 0);
      status = getGitStatus(localRepo.root);
      assert.equal(status.ahead, 0);
      assert.equal(status.behind, 1);

      // Detached HEAD
      assert.equal(localRepo.git(["checkout", "--detach", "-q", "HEAD"]).status, 0);
      status = getGitStatus(localRepo.root);
      assert.equal(status.branch, "HEAD");
      assert.equal(status.ahead, 0);
      assert.equal(status.behind, 0);
    } finally {
      upstreamRepo.cleanup();
      localRepo.cleanup();
    }
  });

  it("distinguishes an output-buffer overflow from a non-repository", async () => {
    if (needsGit) return;
    const repo = createTempGitWorkspace({ commit: false });
    const nogit = createTempWorkspace({ prefix: "vibe-debrief-nogit-" });
    try {
      repo.write("file1.txt", "1\n");
      repo.write("file2.txt", "2\n");
      repo.write("file3.txt", "3\n");

      // In real repository with small maxBuffer (16 bytes): status output overflows
      const overflowStatus = getGitStatus(repo.root, { maxBuffer: 16 });
      assert.notEqual(overflowStatus, null, "overflow status must not return null");
      assert.equal(overflowStatus.errorCode, "ENOBUFS");
      assert.equal(overflowStatus.porcelain, null);
      assert.equal(overflowStatus.files, null);
      assert.equal(overflowStatus.branch, "main");
      assert.equal(overflowStatus.ahead, 0);
      assert.equal(overflowStatus.behind, 0);

      // In non-repository with default and small maxBuffer: returns null
      await withEnv({ GIT_CEILING_DIRECTORIES: tmpdir() }, () => {
        assert.equal(getGitStatus(nogit.root), null);
        assert.equal(getGitStatus(nogit.root, { maxBuffer: 16 }), null);
      });
    } finally {
      repo.cleanup();
      nogit.cleanup();
    }
  });

  it("returns null instead of throwing when git cannot be executed", async () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "a\n" } });
    try {
      const status = await withEnv({ GIT_PATH: join(tmpdir(), "vibe-debrief-definitely-not-git") }, () =>
        getGitStatus(repo.root)
      );
      assert.equal(status, null, "an unusable git binary must degrade to null");
    } finally {
      repo.cleanup();
    }
  });

  it("parsePorcelain ignores empty, misaligned and truncated streams", () => {
    assert.deepEqual(parsePorcelain(""), []);
    assert.deepEqual(parsePorcelain(null), []);
    assert.deepEqual(parsePorcelain(undefined), []);
    assert.deepEqual(parsePorcelain("foo"), []);
    assert.deepEqual(parsePorcelain("M"), []);
    assert.deepEqual(parsePorcelain("M  "), []);
    assert.deepEqual(parsePorcelain("XX file.txt\0"), []);
    assert.deepEqual(parsePorcelain("R  new.txt"), []);
    assert.deepEqual(parsePorcelain("R  new.txt\0"), []);
    assert.deepEqual(parsePorcelain("M  file.txt"), [{ xy: "M ", relPath: "file.txt" }]);
    assert.deepEqual(parsePorcelain("M  file.txt\0"), [{ xy: "M ", relPath: "file.txt" }]);
  });
});

// ---------------------------------------------------------------------------
// getGitDiff
// ---------------------------------------------------------------------------

describe("live-repo-engine getGitDiff", () => {
  it("returns an empty file list for a clean tree", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "a\n" } });
    try {
      const diff = getGitDiff(repo.root);
      assert.notEqual(diff, null);
      assert.deepEqual(diff.files, []);
      assert.equal(diff.raw, "");
    } finally {
      repo.cleanup();
    }
  });

  it("reports added and deleted line counts for a working-tree edit", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      repo.write("a.txt", "one\ntwo\nthree\n");
      const diff = getGitDiff(repo.root);
      assert.equal(diff.files.length, 1, JSON.stringify(diff.files));
      assert.deepEqual(diff.files[0], { added: 2, deleted: 0, path: "a.txt" });
    } finally {
      repo.cleanup();
    }
  });

  it("separates staged from unstaged changes", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      repo.write("a.txt", "one\ntwo\n");
      assert.equal(repo.git(["add", "a.txt"]).status, 0);
      const staged = getGitDiff(repo.root, { staged: true });
      assert.deepEqual(staged.files, [{ added: 1, deleted: 0, path: "a.txt" }]);
      // With --staged the working tree matches the index, so the unstaged
      // comparison against HEAD still resolves, but the plain index-vs-HEAD
      // call must keep reporting the staged line.
      assert.equal(getGitDiff(repo.root).files.length, 1);
    } finally {
      repo.cleanup();
    }
  });

  it("returns null for an unresolvable ref and for an unborn repository", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "a\n" } });
    const unborn = createTempGitWorkspace({ prefix: "vibe-debrief-repo-unborn-", commit: false });
    try {
      assert.equal(getGitDiff(repo.root, { baseRef: "refs/nope/nope" }), null);
      assert.equal(getGitDiff(unborn.root), null);
    } finally {
      repo.cleanup();
      unborn.cleanup();
    }
  });

  it("rejects an option-like baseRef before git runs and creates no file", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      repo.write("a.txt", "one\ntwo\n");
      const before = readdirSync(repo.root).sort();
      for (const baseRef of ["--output=injected-diff.txt", "--output", "-o"]) {
        for (const staged of [false, true]) {
          const result = getGitDiff(repo.root, { baseRef, staged });
          assert.equal(
            result,
            null,
            `baseRef ${JSON.stringify(baseRef)} (staged: ${staged}) must be rejected with null`
          );
        }
      }
      assert.equal(
        existsSync(join(repo.root, "injected-diff.txt")),
        false,
        "an option-like ref must never create a file in the workspace"
      );
      assert.deepEqual(
        readdirSync(repo.root).sort(),
        before,
        "no option-like variant may create any new file in the workspace root"
      );
    } finally {
      repo.cleanup();
    }
  });

  it("reports a staged rename once with old and new paths and real counts", { skip: needsGit }, () => {
    // Four committed lines plus one appended line keep similarity at >= 50%
    // so default rename detection still fires; a 1-line file would fall
    // below the threshold and arrive as delete+add.
    const repo = createTempGitWorkspace({ files: { "src/b.txt": "l1\nl2\nl3\nl4\n" } });
    try {
      assert.equal(repo.git(["mv", "src/b.txt", "src/c.txt"]).status, 0);
      repo.write("src/c.txt", "l1\nl2\nl3\nl4\nl5\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      const paths = diff.files.map((entry) => entry.path);
      assert.deepEqual(paths, ["src/c.txt"], `expected one clean rename entry, got ${JSON.stringify(paths)}`);
      assert.equal(diff.files.length, 1);
      assert.equal(diff.files[0].origPath, "src/b.txt");
      assert.equal(diff.files[0].added, 1);
      assert.equal(diff.files[0].deleted, 0);
    } finally {
      repo.cleanup();
    }
  });

  it("reports a pure rename with zero counts and both paths", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/b.txt": "same\n" } });
    try {
      assert.equal(repo.git(["mv", "src/b.txt", "src/c.txt"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      assert.deepEqual(
        diff.files,
        [{ added: 0, deleted: 0, path: "src/c.txt", origPath: "src/b.txt" }]
      );
    } finally {
      repo.cleanup();
    }
  });

  it("round-trips non-ASCII rename paths unquoted in files and raw", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "héllo-日本語.txt": "same\n" } });
    try {
      assert.equal(repo.git(["mv", "héllo-日本語.txt", "héllo-日本語-new.txt"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      assert.equal(diff.files.length, 1, JSON.stringify(diff.files));
      assert.equal(diff.files[0].path, "héllo-日本語-new.txt");
      assert.equal(diff.files[0].origPath, "héllo-日本語.txt");
      assert.ok(
        diff.raw.includes("héllo-日本語.txt"),
        `raw must carry the literal old path, got ${JSON.stringify(diff.raw)}`
      );
      assert.ok(
        diff.raw.includes("héllo-日本語-new.txt"),
        `raw must carry the literal new path, got ${JSON.stringify(diff.raw)}`
      );
      assert.equal(
        diff.raw.includes("\\3"),
        false,
        `raw must never octal-quote non-ASCII paths, got ${JSON.stringify(diff.raw)}`
      );
    } finally {
      repo.cleanup();
    }
  });

  it("reports binary changes with zero counts", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "bin.dat": "\u0000\u0001\u0002" } });
    try {
      repo.write("bin.dat", "\u0000\u0001\u0002\u0003");
      assert.equal(repo.git(["add", "bin.dat"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      assert.equal(diff.files.length, 1, JSON.stringify(diff.files));
      assert.deepEqual(diff.files[0], { added: 0, deleted: 0, path: "bin.dat" });
    } finally {
      repo.cleanup();
    }
  });

  it("preserves embedded tabs in paths", {
    skip: process.platform === "win32"
      // Win32 refuses control characters (including 0x09) in filenames, so
      // neither plain nor \\?\-prefixed writeFileSync can create the fixture;
      // the parser branch it exercises is platform-independent.
      ? "Windows forbids tab characters in filenames, so the fixture cannot exist"
      : false,
  }, () => {
    const repo = createTempGitWorkspace({ files: { "tab\tname.txt": "one\n" } });
    try {
      repo.write("tab\tname.txt", "one\ntwo\n");
      assert.equal(repo.git(["add", "tab\tname.txt"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      assert.equal(diff.files.length, 1, JSON.stringify(diff.files));
      assert.equal(diff.files[0].path, "tab\tname.txt");
    } finally {
      repo.cleanup();
    }
  });

  it("reports a detected copy once with origPath", { skip: needsGit }, () => {
    // A copy is only detected when its source is modified in the same diff:
    // the new file matches the committed source byte-for-byte while the
    // source itself carries a staged edit.
    const repo = createTempGitWorkspace({ files: { "src/orig.txt": "l1\nl2\nl3\nl4\n" } });
    try {
      repo.write("src/orig.txt", "l1\nl2\nl3\nl4\nl5\n");
      repo.write("src/copy.txt", "l1\nl2\nl3\nl4\n");
      assert.equal(repo.git(["config", "diff.renames", "copies"]).status, 0);
      assert.equal(repo.git(["add", "-A"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      assert.deepEqual(
        diff.files.find((entry) => entry.path === "src/copy.txt"),
        { added: 0, deleted: 0, path: "src/copy.txt", origPath: "src/orig.txt" }
      );
      const sourceEdit = diff.files.find((entry) => entry.path === "src/orig.txt");
      assert.ok(sourceEdit, `source edit entry missing: ${JSON.stringify(diff.files)}`);
      assert.equal(sourceEdit.added, 1);
      assert.equal(sourceEdit.deleted, 0);
    } finally {
      repo.cleanup();
    }
  });

  it("returns null for a staged diff in an unborn repository (documented)", { skip: needsGit }, () => {
    // Documented convention: an unborn HEAD has no diff baseline, so both the
    // default and the staged comparison return null (staged adds remain
    // visible via getGitStatus).
    const repo = createTempGitWorkspace({
      prefix: "vibe-debrief-repo-unborn-staged-",
      files: { "a.txt": "one\n" },
      commit: false
    });
    try {
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(getGitDiff(repo.root, { staged: true }), null);
      assert.equal(getGitDiff(repo.root), null);
    } finally {
      repo.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Blob SHA + live file reads
// ---------------------------------------------------------------------------

describe("live-repo-engine blob SHAs and file reads", () => {
  it("matches git hash-object for a plain relative path", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "hello\n" } });
    try {
      const expected = repo.git(["hash-object", "--", "a.txt"]).stdout.trim();
      assert.match(expected, HEX_SHA);
      assert.equal(getFileBlobSha(repo.root, "a.txt"), expected);
      // The known git blob SHA for "hello\n".
      assert.equal(getFileBlobSha(repo.root, "a.txt"), "ce013625030ba8dba906f756967f9e9ca394464a");
    } finally {
      repo.cleanup();
    }
  });

  it("hashes untracked files in a repository and files outside any repository", () => {
    const plain = createTempWorkspace({ prefix: "vibe-debrief-plain-", files: { "free.txt": "hello\n" } });
    try {
      assert.equal(getFileBlobSha(plain.root, "free.txt"), "ce013625030ba8dba906f756967f9e9ca394464a");
    } finally {
      plain.cleanup();
    }
  });

  it("returns null for a missing path", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-missing-" });
    try {
      assert.equal(getFileBlobSha(workspace.root, "does-not-exist.js"), null);
      assert.deepEqual(readLiveFile(workspace.root, "does-not-exist.js"), {
        content: null,
        blobSha: null,
        exists: false
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("reads file content and reports the working-tree blob SHA", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-read-", files: { "notes.md": "# Notes\n" } });
    try {
      const result = readLiveFile(workspace.root, "notes.md");
      assert.equal(result.exists, true);
      assert.equal(result.content, "# Notes\n");
      assert.match(result.blobSha, HEX_SHA, "blobSha must come from the path-based hash-object call");
    } finally {
      workspace.cleanup();
    }
  });

  it("strictly refuses leading-dash paths on every path-taking export", () => {
    // Story 8.1 containment: "-dash.txt", "./-dash.txt" and
    // "--output=injected.txt" are refused by resolveWorkspacePath before any
    // disk probe or git spawn, and `git hash-object` still receives `--`.
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-dash-",
      files: { "-dash.txt": "dash\n" }
    });
    try {
      for (const hostile of ["-dash.txt", "./-dash.txt", "--output=injected.txt"]) {
        assert.equal(getFileBlobSha(workspace.root, hostile), null, `${hostile} must hash to null`);
        assert.deepEqual(
          readLiveFile(workspace.root, hostile),
          { content: null, blobSha: null, exists: false },
          `${hostile} must not be read`
        );
        assert.deepEqual(extractFileSymbols(workspace.root, hostile), {
          exports: [],
          imports: [],
          functions: [],
          classes: []
        });
        assert.equal(batchGetBlobShas(workspace.root, [hostile]).size, 0, `${hostile} must be omitted`);
        assert.equal(resolveWorkspacePath(workspace.root, hostile), null, `${hostile} must be refused`);
      }
      assert.equal(existsSync(join(workspace.root, "injected.txt")), false, "no file may be created by git options");
      // The dash-prefixed file exists on disk yet is still refused (option
      // injection risk outranks "the file is right there").
      assert.equal(existsSync(join(workspace.root, "-dash.txt")), true);
    } finally {
      workspace.cleanup();
    }
  });

  it("resolves workspace-relative paths that contain spaces and shell metacharacters", () => {
    // Regression guard for Story 8.1 (R1): the old runGit joined argv with
    // spaces into an execSync shell string, so "sp ace.txt" was split and
    // "&" backgrounded a process. spawnSync argument vectors pass names
    // verbatim: a git 2.56/win32 reproduction returned null before the fix
    // while `git hash-object -- "sp ace.txt"` returned a valid SHA.
    // Both files hash identically because their content is identical: the
    // blob SHA of "hello\n" is ce013625030ba8dba906f756967f9e9ca394464a.
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-space-",
      files: { "sp ace.txt": "hello\n", "sp ace & x.txt": "hello\n" }
    });
    const HELLO_SHA = "ce013625030ba8dba906f756967f9e9ca394464a";
    try {
      assert.equal(getFileBlobSha(workspace.root, "sp ace.txt"), HELLO_SHA);
      assert.equal(readLiveFile(workspace.root, "sp ace.txt").blobSha, HELLO_SHA);
      assert.equal(getFileBlobSha(workspace.root, "sp ace & x.txt"), HELLO_SHA);
      const read = readLiveFile(workspace.root, "sp ace & x.txt");
      assert.equal(read.exists, true);
      assert.equal(read.content, "hello\n");
      assert.equal(read.blobSha, HELLO_SHA);
      assert.equal(batchGetBlobShas(workspace.root, ["sp ace & x.txt"]).get("sp ace & x.txt"), HELLO_SHA);
      // Parity with a direct plumbing call: `git hash-object -- 'sp ace & x.txt'`
      // (spawned with an argv vector, so the engine and git see the same name).
      if (gitAvailable) {
        const direct = spawnSync("git", ["hash-object", "--", "sp ace & x.txt"], {
          cwd: workspace.root,
          encoding: "utf8",
          windowsHide: true,
          env: { ...process.env, ...ISOLATED_GIT_ENV }
        });
        assert.equal(direct.status, 0, direct.stderr);
        assert.equal(getFileBlobSha(workspace.root, "sp ace & x.txt"), direct.stdout.trim());
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("refuses to hash or read a path that escapes the workspace root", () => {
    // Story 8.1 containment (R7): before the fix, getFileBlobSha/readLiveFile
    // called resolve(workspaceRoot, relPath) with no check and happily hashed
    // files outside the root (win32 reproduction: "../outside-probe.txt"
    // returned a SHA). mcp-server.mjs forwards args.filePath to these exports.
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-outer-"));
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-inner-", files: {} });
    try {
      const secret = join(parent, "outside-secret.txt");
      writeFileSync(secret, "hello\n", "utf8");
      const escaped = join("..", "outside-secret.txt");
      assert.equal(getFileBlobSha(workspace.root, escaped), null, "a `..` path must not be hashed");
      assert.equal(readLiveFile(workspace.root, escaped).exists, false, "a `..` path must not be read");
      assert.equal(getFileBlobSha(workspace.root, secret), null, "an absolute path must not be hashed");
      assert.equal(readLiveFile(workspace.root, secret).exists, false, "an absolute path must not be read");
      assert.equal(getFileBlobSha(workspace.root, "a/../../outside-secret.txt"), null, "nested `..` must be refused");
      assert.equal(getFileBlobSha(workspace.root, "..\\outside-secret.txt"), null, "backslash `..` must be refused");
      assert.equal(getFileBlobSha(workspace.root, "/etc/passwd"), null, "a POSIX absolute path must be refused");
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
    }
  });

  it("refuses cross-drive and UNC paths without throwing", () => {
    // Windows-specific containment: drive-letter-relative ("D:x.txt"),
    // drive-absolute ("D:\\x.txt"), UNC backslash and forward-slash forms.
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-drive-", files: {} });
    try {
      for (const hostile of [
        "D:outside.txt",
        "D:\\outside.txt",
        "\\\\server\\share\\file.txt",
        "//server/share/file.txt"
      ]) {
        assert.equal(resolveWorkspacePath(workspace.root, hostile), null, `${hostile} must be refused`);
        assert.equal(getFileBlobSha(workspace.root, hostile), null, `${hostile} must not be hashed`);
        assert.equal(readLiveFile(workspace.root, hostile).exists, false, `${hostile} must not be read`);
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps legitimate dot-prefixed names inside the workspace", () => {
    // ".." containment must not over-refuse real dot-prefixed files such as
    // "..foo.txt" (a file whose name starts with two dots).
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-dotfile-",
      files: { "..foo.txt": "hello\n", "src/..bar.js": "export const b = 1;\n" }
    });
    try {
      assert.deepEqual(resolveWorkspacePath(workspace.root, "..foo.txt"), {
        rel: "..foo.txt",
        abs: join(workspace.root, "..foo.txt")
      });
      assert.match(getFileBlobSha(workspace.root, "..foo.txt"), HEX_SHA);
      assert.equal(readLiveFile(workspace.root, "src/..bar.js").exists, true);
    } finally {
      workspace.cleanup();
    }
  });

  it("accepts absolute in-workspace paths only when allowAbsolute is set", () => {
    // Story 11.2: PostToolUse hook payloads carry absolute tool_input paths,
    // so the hook needs the opt-in absolute branch while every existing
    // 2-argument caller keeps the relative-only Epic 8.1 contract.
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-abs-",
      files: { "..foo.txt": "hello\n", "src/..bar.mjs": "export const b = 1;\n", "src/keep.mjs": "x\n" }
    });
    try {
      // Default 2-argument form still refuses absolute paths outright.
      assert.equal(resolveWorkspacePath(workspace.root, join(workspace.root, "src", "keep.mjs")), null);
      assert.equal(resolveWorkspacePath(workspace.root, join(workspace.root, "..foo.txt")), null);
      // Absolute candidates inside the workspace are accepted and normalized.
      const absFoo = resolveWorkspacePath(workspace.root, join(workspace.root, "..foo.txt"), { allowAbsolute: true });
      assert.equal(absFoo?.rel, "..foo.txt");
      assert.equal(absFoo?.abs, join(workspace.root, "..foo.txt"));
      assert.equal(
        resolveWorkspacePath(workspace.root, join(workspace.root, "src", "..bar.mjs"), { allowAbsolute: true })?.rel,
        "src/..bar.mjs"
      );
      // Literal win32 cross-drive probe, valid on win32 and POSIX alike: a
      // C: target can never live inside a D: workspace, whatever the separator.
      assert.equal(resolveWorkspacePath("D:\\workspace", "C:\\Windows\\win.ini", { allowAbsolute: true }), null);
      assert.equal(resolveWorkspacePath("D:\\workspace", "C:/Windows/win.ini", { allowAbsolute: true }), null);
      assert.equal(resolveWorkspacePath("D:\\workspace", "c:\\Windows\\win.ini", { allowAbsolute: true }), null);
      // A prefix-sibling directory is not the workspace.
      assert.equal(resolveWorkspacePath("D:\\ws", "D:\\ws-other\\secret.txt", { allowAbsolute: true }), null);
      assert.equal(
        resolveWorkspacePath(workspace.root, join(workspace.root, "..", "sibling-secret.txt"), { allowAbsolute: true }),
        null
      );
      if (process.platform === "win32") {
        assert.equal(resolveWorkspacePath("D:\\workspace", "D:\\workspace\\..foo.txt", { allowAbsolute: true })?.rel, "..foo.txt");
        assert.equal(resolveWorkspacePath("D:\\workspace", "d:/workspace/src/..bar.mjs", { allowAbsolute: true })?.rel, "src/..bar.mjs");
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("refuses drive-relative, UNC, traversal, NUL, dash and root-self even with allowAbsolute", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-absbad-", files: { "src/keep.mjs": "x\n" } });
    try {
      const hostile = [
        "C:drive-relative.txt",
        "D:foo.txt",
        "\\\\server\\share\\file.txt",
        "//server/share/file.txt",
        "\\\\?\\C:\\Windows\\win.ini",
        "../outside.txt",
        "..\\outside.txt",
        "a/../../outside.txt",
        "a\\..\\..\\outside.txt",
        "..",
        ".",
        "/etc/passwd",
        "-dash.txt",
        "src/bad\0null.mjs"
      ];
      for (const candidate of hostile) {
        assert.equal(resolveWorkspacePath(workspace.root, candidate, { allowAbsolute: true }), null,
          `${JSON.stringify(candidate)} must be refused with allowAbsolute`);
        assert.equal(resolveWorkspacePath(workspace.root, candidate), null,
          `${JSON.stringify(candidate)} must be refused by the default form`);
      }
      // Absolute spellings of the same refusals.
      assert.equal(resolveWorkspacePath(workspace.root, join(workspace.root, "-dash.txt"), { allowAbsolute: true }), null);
      assert.equal(resolveWorkspacePath(workspace.root, workspace.root, { allowAbsolute: true }), null);
      // Drive-less "/" and "\" absolutes depend on hidden cwd drive state.
      assert.equal(resolveWorkspacePath(workspace.root, "\\Windows\\win.ini", { allowAbsolute: true }), null);
    } finally {
      workspace.cleanup();
    }
  });

  it("refuses an escaping symlink even with allowAbsolute", (t) => {
    // A symlink inside the workspace pointing outside passes the lexical
    // check; the realpathSync containment stage must still refuse it (the
    // same divergence Story 11.2 fixed for the post-tool touched list).
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-linkout-"));
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-linkin-", files: {} });
    try {
      const secretDir = join(parent, "outside");
      mkdirSync(secretDir, { recursive: true });
      const secret = join(secretDir, "secret.mjs");
      writeFileSync(secret, "export const s = 1;\n", "utf8");
      const linkPath = join(workspace.root, "escape-link.mjs");
      let made = false;
      try {
        symlinkSync(secret, linkPath, "file");
        made = true;
      } catch (error) {
        if (error.code !== "EPERM" && error.code !== "EACCES") throw error;
      }
      if (!made) {
        t.skip("OS refused symlink creation (no symlink privilege)");
        return;
      }
      assert.equal(resolveWorkspacePath(workspace.root, "escape-link.mjs", { allowAbsolute: true }), null);
      assert.equal(resolveWorkspacePath(workspace.root, linkPath, { allowAbsolute: true }), null);
      assert.equal(getFileBlobSha(workspace.root, "escape-link.mjs"), null);
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
    }
  });

  it("refuses an invalid workspaceRoot instead of throwing", () => {
    // resolveWorkspacePath guards `typeof workspaceRoot !== "string" || !root`;
    // before the fix, null/""/undefined roots threw TypeError from resolve().
    for (const badRoot of [null, undefined, "", 0, {}, []]) {
      assert.equal(resolveWorkspacePath(badRoot, "a.txt"), null, `root ${String(badRoot)} must be refused`);
      assert.equal(getFileBlobSha(badRoot, "a.txt"), null);
      assert.deepEqual(readLiveFile(badRoot, "a.txt"), { content: null, blobSha: null, exists: false });
      assert.equal(batchGetBlobShas(badRoot, ["a.txt"]).size, 0);
    }
  });

  it("reports exists:false for a nested path that does not exist", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-dir-", files: { "src/keep.js": "x\n" } });
    try {
      const missing = readLiveFile(workspace.root, "no/such/file.js");
      assert.equal(missing.exists, false);
      assert.equal(missing.content, null);
    } finally {
      workspace.cleanup();
    }
  });

  it("does not throw when reading a binary file and still reports it exists", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-binary-" });
    try {
      const target = workspace.path("blob.dat");
      writeFileSync(target, Buffer.from([0x00, 0x83, 0xff, 0xfe, 0x0d, 0x0a]));
      let result;
      assert.doesNotThrow(() => {
        result = readLiveFile(workspace.root, "blob.dat");
      });
      assert.equal(result.exists, true);
      assert.equal(result.content, null, "a NUL byte must never be decoded as UTF-8");
    } finally {
      workspace.cleanup();
    }
  });

  it("returns null content for a NUL byte in the middle of an otherwise readable file", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-binary-mid-" });
    try {
      writeFileSync(workspace.path("mid.js"), Buffer.from("abc\0def", "utf8"));
      const result = readLiveFile(workspace.root, "mid.js");
      assert.equal(result.exists, true);
      assert.equal(result.content, null, "binary detection must scan the whole buffer, not a prefix");
    } finally {
      workspace.cleanup();
    }
  });

  it("returns { content: null, blobSha: null, exists: false } without throwing on a directory", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-eisdir-", files: { "lib/keep.js": "x\n" } });
    try {
      assert.doesNotThrow(() => readLiveFile(workspace.root, "lib"));
      assert.deepEqual(readLiveFile(workspace.root, "lib"), { content: null, blobSha: null, exists: false });
      assert.deepEqual(readLiveFile(workspace.root, "lib/keep.js/.."), {
        content: null,
        blobSha: null,
        exists: false
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("reads a regular UTF-8 file and honors includeSha", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-read-",
      files: { "notes.md": "# Notes\n", "lib/keep.js": "x\n" }
    });
    try {
      const withSha = readLiveFile(workspace.root, "notes.md");
      assert.equal(withSha.content, "# Notes\n");
      assert.equal(withSha.exists, true);
      assert.ok(withSha.blobSha === null || HEX_SHA.test(withSha.blobSha), String(withSha.blobSha));

      const withoutSha = readLiveFile(workspace.root, "notes.md", { includeSha: false });
      assert.deepEqual(withoutSha, { content: "# Notes\n", blobSha: null, exists: true });
      // Null/primitive option bags must not throw.
      assert.equal(readLiveFile(workspace.root, "notes.md", null).content, "# Notes\n");
    } finally {
      workspace.cleanup();
    }
  });

  it("returns null content for oversized files without decoding them", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-oversized-" });
    try {
      writeFileSync(workspace.path("default-cap.txt"), Buffer.alloc(1024 * 1024 + 1, 0x61));
      const atDefaultCap = readLiveFile(workspace.root, "default-cap.txt", { includeSha: false });
      assert.deepEqual(atDefaultCap, { content: null, blobSha: null, exists: true });

      writeFileSync(workspace.path("custom.txt"), "abcdefghij");
      assert.equal(readLiveFile(workspace.root, "custom.txt", { maxBytes: 10, includeSha: false }).content, "abcdefghij");
      const overCustomCap = readLiveFile(workspace.root, "custom.txt", { maxBytes: 9, includeSha: false });
      assert.deepEqual(overCustomCap, { content: null, blobSha: null, exists: true });

      // A caller can lower the cap but never raise it above the 1 MiB default.
      const raisedCap = readLiveFile(workspace.root, "default-cap.txt", { maxBytes: 1024 * 1024 * 64 });
      assert.equal(raisedCap.content, null, "maxBytes above the default must be clamped");
    } finally {
      workspace.cleanup();
    }
  });

  it("ignores invalid maxBytes options and falls back to the default cap", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-maxbytes-", files: { "small.txt": "small\n" } });
    try {
      for (const maxBytes of [0, -5, NaN, Infinity, 1.5, "16", {}]) {
        const result = readLiveFile(workspace.root, "small.txt", { maxBytes, includeSha: false });
        assert.deepEqual(result, { content: "small\n", blobSha: null, exists: true }, `maxBytes ${String(maxBytes)}`);
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("returns exists:false for a broken symlink instead of throwing", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-broken-link-" });
    try {
      let linked = false;
      try {
        symlinkSync(workspace.path("does-not-exist.txt"), workspace.path("broken.txt"), "file");
        linked = true;
      } catch {
        try {
          symlinkSync(workspace.path("does-not-exist.txt"), workspace.path("broken.txt"));
          linked = true;
        } catch {
          linked = false;
        }
      }
      if (!linked) {
        // Windows without symlink privileges cannot build this fixture.
        return;
      }
      assert.deepEqual(readLiveFile(workspace.root, "broken.txt"), { content: null, blobSha: null, exists: false });
    } finally {
      workspace.cleanup();
    }
  });

  it("returns exists:false for a chmod 0o000 file on POSIX non-root", () => {
    if (process.platform === "win32" || (typeof process.getuid === "function" && process.getuid() === 0)) {
      return; // root and Windows ignore/deny permission bits differently
    }
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-eacces-", files: { "secret.txt": "hidden\n" } });
    try {
      chmodSync(workspace.path("secret.txt"), 0o000);
      assert.deepEqual(readLiveFile(workspace.root, "secret.txt"), { content: null, blobSha: null, exists: false });
    } finally {
      workspace.cleanup();
    }
  });

  it("spawns at most one git process per read and none for symbol/import scans", { skip: needsGit }, async () => {
    const workspace = createTempGitWorkspace({
      files: {
        "a.txt": "alpha\n",
        "dir/keep.js": "export const keep = 1;\n",
        "src/index.js": "import './b.js';\n",
        "src/b.js": "export const b = 1;\n"
      }
    });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-gittrace-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());
    try {
      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        readLiveFile(workspace.root, "a.txt");
        const reads = gitCalls();
        assert.equal(reads.length, 1, `one read must spawn exactly one git call, got ${JSON.stringify(reads)}`);
        assert.ok(reads[0].startsWith("hash-object -- a.txt"), JSON.stringify(reads));

        resetTrace();
        assert.deepEqual(readLiveFile(workspace.root, "a.txt", { includeSha: false }), {
          content: "alpha\n",
          blobSha: null,
          exists: true
        });
        assert.deepEqual(gitCalls(), [], "includeSha:false must spawn no git process");

        resetTrace();
        readLiveFile(workspace.root, "dir");
        readLiveFile(workspace.root, "missing.txt");
        extractFileSymbols(workspace.root, "src/b.js");
        scanImportGraph(workspace.root, { filePaths: ["src/index.js", "src/b.js"] });
        const leftover = gitCalls();
        assert.deepEqual(leftover, [], `directory/missing/scans must spawn no git process, got ${JSON.stringify(leftover)}`);

        // Story 9.1: computeFreshnessLock folds git HEAD into the digest, so
        // a non-empty snapshot costs exactly one `rev-parse HEAD` spawn.
        resetTrace();
        const tracedLock = computeFreshnessLock(workspace.root, { "a.txt": "deadbeef" });
        const lockCalls = gitCalls();
        assert.match(tracedLock, /^[0-9a-f]{8}$/);
        assert.equal(lockCalls.length, 1, `the lock must be one git spawn, got ${JSON.stringify(lockCalls)}`);
        assert.ok(lockCalls[0].startsWith("rev-parse HEAD"), JSON.stringify(lockCalls));

        resetTrace();
        computeFreshnessLock(workspace.root, { "a.txt": "deadbeef" }, { headSha: "0".repeat(40) });
        computeFreshnessLock(workspace.root, {});
        const pinnedCalls = gitCalls();
        assert.deepEqual(pinnedCalls, [], `a pre-resolved headSha and an empty snapshot must spawn no git process, got ${JSON.stringify(pinnedCalls)}`);
      });

      // The whole trace must never show the dead `--stdin` form (only
      // batchGetBlobShas' `--stdin-paths` is allowed anywhere in the module).
      const everyCall = gitCalls();
      assert.ok(
        !everyCall.some((call) => /--stdin(?![-A-Za-z0-9])/.test(call)),
        `the dead hash-object --stdin spawn must not exist: ${JSON.stringify(everyCall)}`
      );
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// batchGetBlobShas + detectFileChanges + computeFreshnessLock
// ---------------------------------------------------------------------------

describe("live-repo-engine batch SHAs and freshness", () => {
  it("returns an empty map for empty or missing input", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-batch-" });
    try {
      assert.equal(batchGetBlobShas(workspace.root, []).size, 0);
      assert.equal(batchGetBlobShas(workspace.root, null).size, 0);
      assert.equal(batchGetBlobShas(workspace.root, undefined).size, 0);
    } finally {
      workspace.cleanup();
    }
  });

  it("maps tracked paths to their working-tree blob SHA, not the index blob SHA", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "a\n", "src/b.js": "b\n" } });
    try {
      const map = batchGetBlobShas(repo.root, ["src/a.js", "src/b.js"]);
      assert.equal(map.size, 2);
      assert.equal(map.get("src/a.js"), repo.git(["rev-parse", "HEAD:src/a.js"]).stdout.trim());
      assert.match(map.get("src/b.js"), HEX_SHA);
      // An unstaged edit must move the batch value with the working tree, away
      // from the committed blob: the index/HEAD SHA is not the comparison source.
      repo.write("src/a.js", "a\nedited\n");
      const afterEdit = batchGetBlobShas(repo.root, ["src/a.js"]);
      assert.equal(afterEdit.get("src/a.js"), getFileBlobSha(repo.root, "src/a.js"));
      assert.notEqual(
        afterEdit.get("src/a.js"),
        repo.git(["rev-parse", "HEAD:src/a.js"]).stdout.trim(),
        "batch SHA must follow the working tree, not the index blob"
      );
    } finally {
      repo.cleanup();
    }
  });

  it("omits unknown paths from the map instead of inventing entries", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "a\n" } });
    try {
      const map = batchGetBlobShas(repo.root, ["a.txt", "ghost.txt"]);
      assert.deepEqual([...map.keys()], ["a.txt"]);
    } finally {
      repo.cleanup();
    }
  });

  it("classifies unchanged, changed and empty snapshots", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const stagedSha = repo.git(["rev-parse", "HEAD:a.txt"]).stdout.trim();
      assert.deepEqual(detectFileChanges(repo.root, {}), { changed: [], unchanged: [], stale: false });
      assert.deepEqual(detectFileChanges(repo.root, null), { changed: [], unchanged: [], stale: false });
      assert.deepEqual(detectFileChanges(repo.root, { "a.txt": stagedSha }), {
        changed: [],
        unchanged: ["a.txt"],
        stale: false
      });
      assert.deepEqual(detectFileChanges(repo.root, { "a.txt": "0".repeat(40) }), {
        changed: ["a.txt"],
        unchanged: [],
        stale: true
      });
    } finally {
      repo.cleanup();
    }
  });

  it("keeps a file fresh when only the working tree was edited", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const before = getFileBlobSha(repo.root, "a.txt");
      repo.write("a.txt", "one\ntwo\nthree\n");
      const result = detectFileChanges(repo.root, { "a.txt": before });
      assert.deepEqual(result.changed, ["a.txt"], "an unstaged edit must count as changed");
      assert.equal(result.stale, true);
      // Batch and single both hash the working tree via `git hash-object`, so
      // the batch SHA is the post-edit value, never the committed blob.
      assert.equal(
        batchGetBlobShas(repo.root, ["a.txt"]).get("a.txt"),
        getFileBlobSha(repo.root, "a.txt"),
        "batch SHA must equal the post-edit working-tree hash"
      );
      assert.notEqual(
        batchGetBlobShas(repo.root, ["a.txt"]).get("a.txt"),
        repo.git(["rev-parse", "HEAD:a.txt"]).stdout.trim(),
        "batch SHA must differ from the committed blob after an unstaged edit"
      );
    } finally {
      repo.cleanup();
    }
  });

  it("reports an untracked file as fresh when its content is unchanged", { skip: needsGit }, () => {
    // `git hash-object` needs no index entry, so untracked files are
    // first-class inputs to batch reads and freshness snapshots.
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      repo.write("new.js", "console.log(1);\n");
      const sha = getFileBlobSha(repo.root, "new.js");
      assert.match(sha, HEX_SHA);
      assert.deepEqual(detectFileChanges(repo.root, { "new.js": sha }), {
        changed: [],
        unchanged: ["new.js"],
        stale: false
      });
    } finally {
      repo.cleanup();
    }
  });

  it("keys batch SHAs by the full path when names contain spaces or non-ASCII", { skip: needsGit }, () => {
    // Keys come from our own normalized input list and are matched
    // positionally against one SHA line per path, so no output parsing can
    // truncate a key at a space or mangle non-ASCII bytes.
    const repo = createTempGitWorkspace({
      files: { "sp ace.txt": "one\n", "héhé 日本 file.txt": "two\n" }
    });
    try {
      const names = ["sp ace.txt", "héhé 日本 file.txt"];
      const map = batchGetBlobShas(repo.root, names);
      assert.deepEqual([...map.keys()], names, "batch keys must be the exact full paths");
      for (const name of names) {
        assert.equal(map.get(name), getFileBlobSha(repo.root, name), `value must agree for ${name}`);
        assert.equal(
          map.get(name),
          repo.git(["rev-parse", `HEAD:${name}`]).stdout.trim(),
          `clean-tree value must equal the committed blob for ${name}`
        );
      }
    } finally {
      repo.cleanup();
    }
  });

  it("omits escaping paths from batch maps and reports them as changed", { skip: needsGit }, () => {
    // Story 8.1 containment across batch exports: `..`, absolute, UNC and
    // leading-dash keys never enter the SHA map, and detectFileChanges treats
    // them as changed instead of probing outside the workspace root.
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const hostileKeys = ["../outside.txt", "C:\\Windows\\win.ini", "//srv/share/x.txt", "-dash.txt"];
      const map = batchGetBlobShas(repo.root, ["a.txt", ...hostileKeys]);
      assert.deepEqual([...map.keys()], ["a.txt"]);
      const result = detectFileChanges(repo.root, Object.fromEntries(hostileKeys.map((k) => [k, "0".repeat(40)])));
      assert.deepEqual([...result.changed].sort(), [...hostileKeys].sort());
      assert.deepEqual(result.unchanged, []);
      assert.equal(result.stale, true);
    } finally {
      repo.cleanup();
    }
  });

  it("normalizes ./ and backslash keys to one forward-slash map key", { skip: needsGit }, () => {
    // "./src/a.js", "src\\a.js" and "src/a.js" must land on the same map key
    // and be reported unchanged against a snapshot taken via any of them.
    // Backslash is a path separator only on Windows — on POSIX runners a
    // backslash is a legal filename byte, so that spelling is asserted only
    // where it means something.
    const spellings = ["./src/a.js", "src/a.js"];
    if (process.platform === "win32") spellings.push("src\\a.js");
    const repo = createTempGitWorkspace({ files: { "src/a.js": "one\n" } });
    try {
      const map = batchGetBlobShas(repo.root, spellings);
      assert.deepEqual([...map.keys()], ["src/a.js"], "all spellings must collapse to one key");
      const sha = map.get("src/a.js");
      assert.match(sha, HEX_SHA);
      for (const key of spellings) {
        assert.deepEqual(detectFileChanges(repo.root, { [key]: sha }), {
          changed: [],
          unchanged: [key],
          stale: false
        });
      }
    } finally {
      repo.cleanup();
    }
  });

  it("agrees with getFileBlobSha across every tree state and omits deleted files", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({
      files: {
        "a.txt": "one\n",
        "sp ace.txt": "two\n",
        "héhé 日本 file.txt": "three\n",
        "gone.txt": "four\n"
      }
    });
    try {
      const goneSha = getFileBlobSha(repo.root, "gone.txt");
      repo.write("a.txt", "one\nedited\n"); // unstaged edit
      repo.write("new.js", "console.log(2);\n"); // untracked
      unlinkSync(join(repo.root, "gone.txt")); // deleted from the working tree
      const map = batchGetBlobShas(repo.root, [
        "a.txt",
        "sp ace.txt",
        "héhé 日本 file.txt",
        "new.js",
        "gone.txt"
      ]);
      assert.equal(map.size, 4, `expected the four existing paths, got ${JSON.stringify([...map.keys()])}`);
      assert.equal(map.has("gone.txt"), false, "a deleted file must be omitted from the map");
      for (const name of ["a.txt", "sp ace.txt", "héhé 日本 file.txt", "new.js"]) {
        assert.match(map.get(name), HEX_SHA);
        assert.equal(
          map.get(name),
          getFileBlobSha(repo.root, name),
          `single and batch SHAs must agree for ${name}`
        );
      }
      assert.deepEqual(detectFileChanges(repo.root, { "gone.txt": goneSha }), {
        changed: ["gone.txt"],
        unchanged: [],
        stale: true
      });
    } finally {
      repo.cleanup();
    }
  });

  it("keeps single and batch SHAs equal when text filters apply", { skip: needsGit }, () => {
    // Both paths run `git hash-object` on the path, so clean filters
    // (.gitattributes / core.autocrlf) apply identically; a switch to
    // content-mode `--stdin` or `--no-filters` would break this equality.
    const repo = createTempGitWorkspace({ commit: false });
    try {
      assert.equal(repo.git(["config", "core.autocrlf", "true"]).status, 0);
      repo.write(".gitattributes", "* text=auto\n");
      repo.write("crlf.txt", "alpha\r\nbeta\r\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(repo.git(["commit", "-qm", "crlf fixture"]).status, 0);
      const single = getFileBlobSha(repo.root, "crlf.txt");
      const batch = batchGetBlobShas(repo.root, ["crlf.txt"]).get("crlf.txt");
      const head = repo.git(["rev-parse", "HEAD:crlf.txt"]).stdout.trim();
      assert.match(single, HEX_SHA);
      assert.equal(single, batch, "single and batch reads must apply the same clean filters");
      assert.equal(single, head, "the filtered working-tree hash must equal the committed blob");
    } finally {
      repo.cleanup();
    }
  });

  it("omits an embedded-newline path from the batch without corrupting other keys", {
    skip: process.platform === "win32"
      // Win32 refuses control characters (including 0x0A) in filenames, so
      // neither plain nor \\?\-prefixed writeFileSync can create the fixture;
      // the line-oriented --stdin-paths behavior it exercises is
      // platform-independent.
      ? "Windows forbids newline characters in filenames, so the fixture cannot exist"
      : false,
  }, () => {
    const repo = createTempGitWorkspace({ files: { "ok.txt": "fine\n" } });
    try {
      writeFileSync(join(repo.root, "new\nline.txt"), "nl\n");
      const map = batchGetBlobShas(repo.root, ["ok.txt", "new\nline.txt"]);
      assert.deepEqual([...map.keys()], ["ok.txt"], "only the representable path enters the batch");
      assert.match(map.get("ok.txt"), HEX_SHA);
      const single = getFileBlobSha(repo.root, "new\nline.txt");
      assert.match(single, HEX_SHA, "argv-based single reads still hash newline names");
      assert.deepEqual(detectFileChanges(repo.root, { "new\nline.txt": single }), {
        changed: ["new\nline.txt"],
        unchanged: [],
        stale: true
      });
    } finally {
      repo.cleanup();
    }
  });

  it("hashes a large batch and a snapshot in one git spawn each", { skip: needsGit }, async () => {
    const files = {};
    for (let i = 0; i < 200; i++) files[`f${String(i).padStart(3, "0")}.txt`] = `body ${i}\n`;
    const repo = createTempGitWorkspace({ files });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-gittrace-batch-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const gitCalls = () => readFileSync(tracePath, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"))
      .map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());
    try {
      const paths = Object.keys(files);
      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const map = batchGetBlobShas(repo.root, paths);
        const calls = gitCalls();
        assert.equal(calls.length, 1, `a 200-path batch must be one git spawn, got ${JSON.stringify(calls)}`);
        assert.ok(calls[0].startsWith("hash-object --stdin-paths"), JSON.stringify(calls));
        assert.equal(map.size, 200);
        for (const spot of ["f000.txt", "f100.txt", "f199.txt"]) {
          assert.equal(map.get(spot), getFileBlobSha(repo.root, spot), `spot-check ${spot}`);
        }

        resetTrace();
        const snapshotPaths = paths.slice(0, 3);
        const snapshot = Object.fromEntries(snapshotPaths.map((p) => [p, map.get(p)]));
        const result = detectFileChanges(repo.root, snapshot);
        const snapshotCalls = gitCalls();
        assert.equal(
          snapshotCalls.length,
          1,
          `a 3-key snapshot must be one git spawn, got ${JSON.stringify(snapshotCalls)}`
        );
        assert.deepEqual(result, { changed: [], unchanged: snapshotPaths, stale: false });
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      repo.cleanup();
    }
  });

  it("returns agreeing single and batch SHAs in a non-git workspace", () => {
    // `git hash-object` needs no repository, so freshness semantics work
    // unchanged in plain directories (the no-git fallback paths).
    const plain = createTempWorkspace({ prefix: "vibe-debrief-nogit-sha-", files: { "f.txt": "plain\n" } });
    try {
      const single = getFileBlobSha(plain.root, "f.txt");
      const batch = batchGetBlobShas(plain.root, ["f.txt"]);
      assert.match(single, HEX_SHA);
      assert.equal(single, batch.get("f.txt"), "single and batch must agree outside any repository");
      assert.deepEqual(detectFileChanges(plain.root, { "f.txt": single }), {
        changed: [],
        unchanged: ["f.txt"],
        stale: false
      });
    } finally {
      plain.cleanup();
    }
  });

  it("computes a deterministic, order-independent hex lock", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-lock-" });
    try {
      assert.equal(computeFreshnessLock(workspace.root, {}), "empty");
      assert.equal(computeFreshnessLock(workspace.root, null), "empty");
      const a = computeFreshnessLock(workspace.root, { "a.js": "1111", "b.js": "2222" });
      const b = computeFreshnessLock(workspace.root, { "b.js": "2222", "a.js": "1111" });
      const c = computeFreshnessLock(workspace.root, { "a.js": "1111", "b.js": "3333" });
      assert.match(a, /^[0-9a-f]{8}$/);
      assert.equal(a, b, "lock must not depend on key insertion order");
      assert.notEqual(a, c, "lock must change when a blob SHA changes");
    } finally {
      workspace.cleanup();
    }
  });

  it("computes the same lock in a non-git workspace (no git dependency)", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-lock2-" });
    try {
      const lock = computeFreshnessLock(workspace.root, { "a.js": "deadbeef" });
      assert.equal(lock, computeFreshnessLock(join(tmpdir(), "vibe-debrief-absent-root"), { "a.js": "deadbeef" }));
    } finally {
      workspace.cleanup();
    }
  });

  it("changes the lock after an out-of-band working-tree edit", { skip: needsGit }, () => {
    // Story 9.1 acceptance: the lock is grounded on live disk, not git's
    // staged index — an edit that never touches `git add` must flip it.
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n", "b.txt": "two\n" } });
    try {
      const files = ["a.txt", "b.txt"];
      const before = Object.fromEntries(files.map((p) => [p, batchGetBlobShas(repo.root, files).get(p)]));
      const lockBefore = computeFreshnessLock(repo.root, before);
      repo.write("a.txt", "one\nedited out of band\n");
      const after = Object.fromEntries(files.map((p) => [p, batchGetBlobShas(repo.root, files).get(p)]));
      const lockAfter = computeFreshnessLock(repo.root, after);
      assert.match(lockAfter, /^[0-9a-f]{8}$/);
      assert.notEqual(lockBefore, lockAfter, "an out-of-band edit must flip the freshness lock");
    } finally {
      repo.cleanup();
    }
  });

  it("changes the lock when a commit advances HEAD with identical file SHAs", { skip: needsGit }, () => {
    // Story 9.1 acceptance: HEAD is folded into the digest, so a
    // commit/checkout/rebase that moves HEAD flips the lock even when the
    // watched working-tree SHAs are byte-identical.
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const snapshot = { "a.txt": getFileBlobSha(repo.root, "a.txt") };
      assert.match(snapshot["a.txt"], HEX_SHA);
      const lockBefore = computeFreshnessLock(repo.root, snapshot);
      repo.write("b.txt", "two\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      const stamp = "2026-01-06T10:00:00+00:00";
      assert.equal(
        repo.git(["commit", "-qm", "second commit"], { GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp }).status,
        0
      );
      const lockAfter = computeFreshnessLock(repo.root, snapshot);
      assert.match(lockAfter, /^[0-9a-f]{8}$/);
      assert.notEqual(lockBefore, lockAfter, "a commit moving HEAD must flip the lock with unchanged SHAs");
    } finally {
      repo.cleanup();
    }
  });

  it("keeps the lock stable under key reordering and ./ spellings in a real repo", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "export const a = 1;\n", "src/b.js": "export const b = 2;\n" } });
    try {
      const shas = batchGetBlobShas(repo.root, ["a.js", "src/b.js"]);
      const shaA = shas.get("a.js");
      const shaB = shas.get("src/b.js");
      assert.match(shaA, HEX_SHA);
      assert.match(shaB, HEX_SHA);
      const one = computeFreshnessLock(repo.root, { "a.js": shaA, "src/b.js": shaB });
      const reordered = computeFreshnessLock(repo.root, { "src/b.js": shaB, "a.js": shaA });
      const dotted = computeFreshnessLock(repo.root, { "./a.js": shaA, "./src/b.js": shaB });
      assert.match(one, /^[0-9a-f]{8}$/);
      assert.equal(reordered, one, "key insertion order must not change the lock");
      assert.equal(dotted, one, `"./" spellings must normalize to the same lock`);
    } finally {
      repo.cleanup();
    }
  });

  it("flags raw non-string snapshot values as changed, never fresh", { skip: needsGit }, () => {
    // detectFileChanges keeps its strict Record<relPath, string> contract:
    // a raw { blobSha } object (the pre-9.1 atlas_scan bug) fails safe.
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const shaA = getFileBlobSha(repo.root, "a.txt");
      assert.deepEqual(detectFileChanges(repo.root, { "a.txt": { blobSha: shaA } }), {
        changed: ["a.txt"],
        unchanged: [],
        stale: true
      });
    } finally {
      repo.cleanup();
    }
  });

  it("sees unmodified atlas_scan-style litFiles as fresh via extractLitBlobShas", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "export const a = 1;\n", "legacy.js": "module.exports = 1;\n" } });
    try {
      const shaA = getFileBlobSha(repo.root, "a.js");
      const shaLegacy = getFileBlobSha(repo.root, "legacy.js");
      const emptyNull = extractLitBlobShas(null);
      assert.equal(
        Object.getPrototypeOf(emptyNull),
        null,
        "extract map must use a null prototype so a file literally named __proto__ survives"
      );
      assert.deepEqual({ ...emptyNull }, {});
      assert.deepEqual({ ...extractLitBlobShas({}) }, {});
      const litFiles = {
        "a.js": { blobSha: shaA, litAtMs: 1, inspectedSymbols: ["a"], aiChurnSinceLit: 0 },
        "legacy.js": shaLegacy,
        "ghost.js": { blobSha: null, litAtMs: 2 }
      };
      const snapshot = extractLitBlobShas(litFiles);
      assert.deepEqual({ ...snapshot }, { "a.js": shaA, "legacy.js": shaLegacy, "ghost.js": "" });
      const clean = detectFileChanges(repo.root, snapshot);
      assert.deepEqual(clean.unchanged, ["a.js", "legacy.js"], "unmodified lit files must not be flagged stale");
      assert.deepEqual(clean.changed, ["ghost.js"], "a corrupt/missing blobSha fails safe to changed");
      assert.equal(clean.stale, true);

      // The same lit map with only the healthy entries is fully fresh.
      const healthy = extractLitBlobShas({ "a.js": litFiles["a.js"], "legacy.js": litFiles["legacy.js"] });
      assert.deepEqual(detectFileChanges(repo.root, healthy), {
        changed: [],
        unchanged: ["a.js", "legacy.js"],
        stale: false
      });

      repo.write("a.js", "export const a = 1;\n// touched out of band\n");
      assert.deepEqual(detectFileChanges(repo.root, extractLitBlobShas({ "a.js": litFiles["a.js"] })), {
        changed: ["a.js"],
        unchanged: [],
        stale: true
      }, "an out-of-band edit of a lit file must be reported changed");
    } finally {
      repo.cleanup();
    }
  });

  it("captures a git-hash freshness lock and its components", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "const a = 1;\n", "docs/note.txt": "hi\n" } });
    try {
      const lock = captureFreshnessLock(repo.root, ["src/a.js", "docs/note.txt"]);
      assert.notEqual(lock, null);
      assert.match(lock.lock, /^[0-9a-f]{8}$/);
      assert.match(lock.headSha, HEX_SHA);
      assert.equal(typeof lock.files, "object");
      assert.match(lock.files["src/a.js"], HEX_SHA);
      assert.match(lock.files["docs/note.txt"], HEX_SHA);
      assert.match(lock.lockedAt, /^\d{4}-\d{2}-\d{2}T/);
    } finally {
      repo.cleanup();
    }
  });

  it("captureFreshnessLock returns an empty lock with zero spawns when no hashable paths exist", { skip: needsGit }, async () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n" } });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-capture-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());

    try {
      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const emptyArr = captureFreshnessLock(repo.root, []);
        assert.deepEqual(emptyArr, {
          lock: "empty",
          headSha: null,
          files: {},
          lockedAt: emptyArr.lockedAt
        });
        assert.match(emptyArr.lockedAt, /^\d{4}-\d{2}-\d{2}T/);
        assert.deepEqual(gitCalls(), [], "empty paths array must spawn zero git processes");

        resetTrace();
        const missing = captureFreshnessLock(repo.root, ["missing.js", "../escape.js"]);
        assert.equal(missing.lock, "empty");
        assert.equal(missing.headSha, null);
        assert.deepEqual(missing.files, {});
        assert.deepEqual(gitCalls(), [], "unresolvable/missing paths must spawn zero git processes");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      repo.cleanup();
    }
  });

  it("captureFreshnessLock returns null when git is unavailable", () => {
    const ws = createTempWorkspace({ files: { "src/a.js": "1\n" } });
    try {
      withEnv({ GIT_PATH: join(tmpdir(), "missing-git-binary-xyz") }, () => {
        const lock = captureFreshnessLock(ws.root, ["src/a.js"]);
        assert.equal(lock, null);
      });
    } finally {
      ws.cleanup();
    }
  });

  it("detectFileChanges with options.currentShas skips spawn and matches two-argument result", { skip: needsGit }, async () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n", "b.js": "2\n" } });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-detect-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());

    try {
      const shas = batchGetBlobShas(repo.root, ["a.js", "b.js"]);
      const since = { "a.js": shas.get("a.js"), "b.js": "old-sha" };

      const standard = detectFileChanges(repo.root, since);
      assert.deepEqual(standard, {
        changed: ["b.js"],
        unchanged: ["a.js"],
        stale: true
      });

      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const optimized = detectFileChanges(repo.root, since, { currentShas: shas });
        assert.deepEqual(optimized, standard);
        assert.deepEqual(gitCalls(), [], "detectFileChanges with options.currentShas must spawn zero git processes");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      repo.cleanup();
    }
  });

  it("assessFreshnessLocks reports live then flips to stale on an out-of-band disk edit", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "export const a = 1;\n" } });
    try {
      const lock = captureFreshnessLock(repo.root, ["src/a.js"]);
      assert.notEqual(lock, null);

      const { results: assessedLive } = assessFreshnessLocks(repo.root, [lock]);
      assert.equal(assessedLive.length, 1);
      assert.equal(assessedLive[0].status, "live");
      assert.equal(assessedLive[0].stale, false);
      assert.equal(assessedLive[0].currentLock, lock.lock);
      assert.equal(assessedLive[0].headChanged, false);
      assert.deepEqual(assessedLive[0].changed, []);
      assert.deepEqual(assessedLive[0].unchanged, ["src/a.js"]);

      // Out-of-band edit on disk
      repo.write("src/a.js", "export const a = 2;\n");

      const { results: assessedStale } = assessFreshnessLocks(repo.root, [lock]);
      assert.equal(assessedStale.length, 1);
      assert.equal(assessedStale[0].status, "stale");
      assert.equal(assessedStale[0].stale, true);
      assert.notEqual(assessedStale[0].currentLock, lock.lock);
      assert.equal(assessedStale[0].lock, lock.lock);
      assert.equal(assessedStale[0].headChanged, false);
      assert.deepEqual(assessedStale[0].changed, ["src/a.js"]);
      assert.deepEqual(assessedStale[0].unchanged, []);
    } finally {
      repo.cleanup();
    }
  });

  it("assessFreshnessLocks reports stale on HEAD commit even when watched files are unchanged", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "export const a = 1;\n" } });
    try {
      const lock = captureFreshnessLock(repo.root, ["src/a.js"]);
      assert.notEqual(lock, null);

      // Make a new commit that touches unrelated file
      repo.write("unrelated.txt", "new file\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(repo.git(["commit", "-qm", "second commit"]).status, 0);

      const { results: assessed } = assessFreshnessLocks(repo.root, [lock]);
      assert.equal(assessed.length, 1);
      assert.equal(assessed[0].status, "stale");
      assert.equal(assessed[0].stale, true);
      assert.equal(assessed[0].headChanged, true);
      assert.notEqual(assessed[0].currentHeadSha, lock.headSha);
      assert.notEqual(assessed[0].currentLock, lock.lock);
      assert.deepEqual(assessed[0].changed, []);
      assert.deepEqual(assessed[0].unchanged, ["src/a.js"]);
    } finally {
      repo.cleanup();
    }
  });

  it("assessFreshnessLocks reports stale when a watched file is deleted", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "export const a = 1;\n" } });
    try {
      const lock = captureFreshnessLock(repo.root, ["src/a.js"]);
      rmSync(repo.path("src/a.js"));

      const { results: assessed } = assessFreshnessLocks(repo.root, [lock]);
      assert.equal(assessed.length, 1);
      assert.equal(assessed[0].status, "stale");
      assert.equal(assessed[0].stale, true);
      assert.deepEqual(assessed[0].changed, ["src/a.js"]);
      assert.notEqual(assessed[0].currentLock, lock.lock);
    } finally {
      repo.cleanup();
    }
  });

  it("assessFreshnessLocks degrades to git-unavailable when git binary is missing", () => {
    const ws = createTempWorkspace({ files: { "src/a.js": "1\n" } });
    try {
      const fakeLock = {
        lock: "12345678",
        headSha: "0".repeat(40),
        files: { "src/a.js": "0".repeat(40) },
        lockedAt: new Date().toISOString()
      };
      withEnv({ GIT_PATH: join(tmpdir(), "missing-git-binary-xyz") }, () => {
        const { results: assessed } = assessFreshnessLocks(ws.root, [fakeLock]);
        assert.equal(assessed.length, 1);
        assert.equal(assessed[0].status, "degraded");
        assert.equal(assessed[0].stale, true);
        assert.equal(assessed[0].reason, "git-unavailable");
        assert.equal(assessed[0].currentLock, null);
        assert.equal(assessed[0].currentHeadSha, null);
        assert.equal(assessed[0].headChanged, false);
        assert.deepEqual(assessed[0].changed, []);
        assert.deepEqual(assessed[0].unchanged, []);
      });
    } finally {
      ws.cleanup();
    }
  });

  it("assessFreshnessLocks spawns at most 2 git processes for multiple locks, and 0 when empty", { skip: needsGit }, async () => {
    const repo = createTempGitWorkspace({
      files: {
        "src/a.js": "1\n",
        "src/b.js": "2\n",
        "src/c.js": "3\n"
      }
    });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-assess-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());

    try {
      const lock1 = captureFreshnessLock(repo.root, ["src/a.js"]);
      const lock2 = captureFreshnessLock(repo.root, ["src/b.js"]);
      const lock3 = captureFreshnessLock(repo.root, ["src/c.js"]);

      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const { results: assessed } = assessFreshnessLocks(repo.root, [lock1, lock2, lock3]);
        assert.equal(assessed.length, 3);
        const calls = gitCalls();
        assert.equal(calls.length, 2, `assessFreshnessLocks must spawn exactly 2 git calls, got ${JSON.stringify(calls)}`);
        assert.ok(calls.some((c) => c.startsWith("hash-object --stdin-paths")), JSON.stringify(calls));
        assert.ok(calls.some((c) => c.startsWith("rev-parse HEAD")), JSON.stringify(calls));

        resetTrace();
        const { results: emptyLocks } = assessFreshnessLocks(repo.root, [
          { lock: "empty", files: {} },
          { lock: "empty", files: {} },
          { lock: "empty", files: {} }
        ]);
        assert.equal(emptyLocks.length, 3);
        assert.equal(emptyLocks[0].status, "live");
        assert.deepEqual(gitCalls(), [], "assessing only empty locks must spawn zero git processes");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      repo.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// buildChangeTimeline
// ---------------------------------------------------------------------------

describe("live-repo-engine buildChangeTimeline", () => {
  function commitHistory(repo, steps) {
    for (const step of steps) {
      if (step.files) {
        for (const [relPath, content] of Object.entries(step.files)) {
          repo.write(relPath, content);
        }
        assert.equal(repo.git(["add", "-A"]).status, 0);
      }
      const commitArgs = ["commit", "-qm", step.subject];
      if (!step.files || Object.keys(step.files).length === 0) {
        commitArgs.push("--allow-empty");
      }
      const env = {
        GIT_AUTHOR_DATE: step.stamp,
        GIT_COMMITTER_DATE: step.stamp
      };
      assert.equal(repo.git(commitArgs, env).status, 0);
    }
  }

  it("returns empty collections outside a repository and for an unborn HEAD", () => {
    const plain = createTempWorkspace({ prefix: "vibe-debrief-norepo-" });
    const unborn = createTempGitWorkspace({ prefix: "vibe-debrief-repo-unborn2-", commit: false });
    try {
      assert.deepEqual(buildChangeTimeline(plain.root), { commits: [], fileTimeline: [] });
      assert.deepEqual(buildChangeTimeline(unborn.root), { commits: [], fileTimeline: [] });
    } finally {
      plain.cleanup();
      unborn.cleanup();
    }
  });

  it("parses commit headers from a single-commit history", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n", "docs/b.md": "x\n" } });
    try {
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.equal(timeline.commits.length, 1, JSON.stringify(timeline.commits));
      const commit = timeline.commits[0];
      assert.match(commit.hash, HEX_SHA);
      assert.equal(commit.author, "Vibe Debrief Tests");
      assert.equal(commit.email, "tests@vibe-debrief.local");
      assert.equal(commit.subject, "initial commit");
      assert.match(commit.date, /^2026-01-05T10:00:00/, "author date must come from %aI");
      assert.ok(Array.isArray(commit.files));
      assert.ok(Array.isArray(timeline.fileTimeline));
    } finally {
      repo.cleanup();
    }
  });

  it("attaches each commit's changed files and aggregates the file timeline", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n", "docs/b.md": "x\n" } });
    try {
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.deepEqual([...timeline.commits[0].files].sort(), ["a.js", "docs/b.md"]);
      assert.deepEqual(
        [...timeline.fileTimeline].sort((a, b) => a.relPath.localeCompare(b.relPath)),
        [
          {
            relPath: "a.js",
            lastTouched: timeline.commits[0].date,
            commitCount: 1,
            authors: ["Vibe Debrief Tests"]
          },
          {
            relPath: "docs/b.md",
            lastTouched: timeline.commits[0].date,
            commitCount: 1,
            authors: ["Vibe Debrief Tests"]
          }
        ]
      );
    } finally {
      repo.cleanup();
    }
  });

  it("honors maxCommits and an out-of-range sinceDays window", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n" } });
    try {
      repo.write("b.js", "2\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(
        repo.git(["commit", "-qm", "second"], {
          GIT_AUTHOR_DATE: "2026-01-06T11:00:00+00:00",
          GIT_COMMITTER_DATE: "2026-01-06T11:00:00+00:00"
        }).status,
        0
      );
      assert.deepEqual(buildChangeTimeline(repo.root, { maxCommits: 1, sinceDays: 3650 }).commits.map((c) => c.subject), [
        "second"
      ]);
      // Both commits are dated 2026-01-05/06, far outside a 30-day window.
      assert.deepEqual(buildChangeTimeline(repo.root, { sinceDays: 30 }), { commits: [], fileTimeline: [] });
    } finally {
      repo.cleanup();
    }
  });

  it("reports every commit in a multi-commit history within the default cap", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      commitHistory(repo, [
        { subject: "c1", stamp: "2026-01-05T10:00:00+00:00", files: { "a.js": "1\n", "b.js": "1\n" } },
        { subject: "c2", stamp: "2026-01-05T11:00:00+00:00", files: { "a.js": "2\n" } },
        { subject: "c3", stamp: "2026-01-05T12:00:00+00:00", files: { "a.js": "3\n", "c.js": "1\n" } },
        { subject: "c4", stamp: "2026-01-05T13:00:00+00:00", files: {} },
        { subject: "c5", stamp: "2026-01-05T14:00:00+00:00", files: { "d.js": "1\n" } }
      ]);
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.deepEqual(timeline.commits.map((c) => c.subject), ["c5", "c4", "c3", "c2", "c1"]);
      assert.deepEqual(timeline.commits[0].files, ["d.js"]);
      assert.deepEqual(timeline.commits[1].files, []);
      assert.deepEqual([...timeline.commits[2].files].sort(), ["a.js", "c.js"]);
      assert.deepEqual(timeline.commits[3].files, ["a.js"]);
      assert.deepEqual([...timeline.commits[4].files].sort(), ["a.js", "b.js"]);

      const counts = Object.fromEntries(timeline.fileTimeline.map((e) => [e.relPath, e.commitCount]));
      assert.deepEqual(counts, { "a.js": 3, "b.js": 1, "c.js": 1, "d.js": 1 });

      for (const entry of timeline.fileTimeline) {
        assert.ok(!entry.relPath.includes("\0"), `bogus timeline entry: ${entry.relPath}`);
      }
    } finally {
      repo.cleanup();
    }
  });

  it("keeps lastTouched on the real latest touch across UTC offsets", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      commitHistory(repo, [
        { subject: "c1", stamp: "2026-01-06T09:00:00+01:00", files: { "a.js": "1\n" } },
        { subject: "c2", stamp: "2026-01-06T08:30:00+00:00", files: { "a.js": "2\n" } }
      ]);
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.equal(timeline.commits.length, 2);
      const aEntry = timeline.fileTimeline.find((e) => e.relPath === "a.js");
      assert.ok(aEntry);
      assert.equal(aEntry.commitCount, 2);
      assert.ok(aEntry.lastTouched.startsWith("2026-01-06T08:30:00"));
      assert.equal(aEntry.lastTouched, timeline.commits[0].date);
    } finally {
      repo.cleanup();
    }
  });

  it("clamps maxCommits to a hard ceiling and treats non-finite values as the default", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      commitHistory(repo, [
        { subject: "c1", stamp: "2026-01-05T10:00:00+00:00", files: { "a.js": "1\n", "b.js": "1\n" } },
        { subject: "c2", stamp: "2026-01-05T11:00:00+00:00", files: { "a.js": "2\n" } },
        { subject: "c3", stamp: "2026-01-05T12:00:00+00:00", files: { "a.js": "3\n", "c.js": "1\n" } },
        { subject: "c4", stamp: "2026-01-05T13:00:00+00:00", files: {} },
        { subject: "c5", stamp: "2026-01-05T14:00:00+00:00", files: { "d.js": "1\n" } }
      ]);
      assert.deepEqual(
        buildChangeTimeline(repo.root, { maxCommits: 3, sinceDays: 3650 }).commits.map((c) => c.subject),
        ["c5", "c4", "c3"]
      );
      assert.deepEqual(
        buildChangeTimeline(repo.root, { maxCommits: 1e9, sinceDays: 3650 }).commits.map((c) => c.subject),
        ["c5", "c4", "c3", "c2", "c1"]
      );
      assert.deepEqual(
        buildChangeTimeline(repo.root, { maxCommits: Infinity, sinceDays: 3650 }).commits.map((c) => c.subject),
        ["c5", "c4", "c3", "c2", "c1"]
      );
      assert.deepEqual(
        buildChangeTimeline(repo.root, { maxCommits: -5, sinceDays: 3650 }).commits.map((c) => c.subject),
        ["c5"]
      );
    } finally {
      repo.cleanup();
    }
  });

  it("passes --since and the commit cap as single argv elements", { skip: needsGit }, async () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n" } });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace2-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const getStartArgv = () => {
      const lines = readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0)
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return null;
          }
        })
        .filter((obj) => obj && obj.event === "start");
      assert.equal(lines.length, 1, `expected 1 start event, got ${lines.length}`);
      return lines[0].argv;
    };
    try {
      await withEnv({ GIT_TRACE2_EVENT: tracePath }, () => {
        resetTrace();
        buildChangeTimeline(repo.root, { maxCommits: 20, sinceDays: 30 });
        const argv1 = getStartArgv();
        assert.ok(argv1.includes("-20"));
        assert.equal(argv1.filter((arg) => arg === "--since=30 days ago").length, 1);
        assert.ok(!argv1.some((arg) => arg.includes('"')));

        resetTrace();
        buildChangeTimeline(repo.root, { maxCommits: 1e9, sinceDays: 3650 });
        const argv2 = getStartArgv();
        assert.ok(argv2.includes("-500"));
        assert.equal(argv2.filter((arg) => arg === "--since=3650 days ago").length, 1);
        assert.ok(!argv2.some((arg) => arg.includes('"')));

        resetTrace();
        buildChangeTimeline(repo.root, { maxCommits: Infinity, sinceDays: 3650 });
        const argv3 = getStartArgv();
        assert.ok(argv3.includes("-20"));
        assert.ok(!argv3.includes("-Infinity"));
        assert.ok(!argv3.some((arg) => arg.includes('"')));

        resetTrace();
        buildChangeTimeline(repo.root, { maxCommits: 20, sinceDays: 0 });
        const argv4 = getStartArgv();
        assert.ok(argv4.includes("-20"));
        assert.ok(!argv4.some((arg) => arg.startsWith("--since")));
        assert.ok(!argv4.some((arg) => arg.includes('"')));
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      repo.cleanup();
    }
  });

  it("treats null and non-object options as the default without throwing", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n" } });
    try {
      const def = buildChangeTimeline(repo.root);
      assert.deepEqual(buildChangeTimeline(repo.root, null), def);
      assert.deepEqual(buildChangeTimeline(repo.root, undefined), def);
      assert.deepEqual(buildChangeTimeline(repo.root, 42), def);
    } finally {
      repo.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// deriveRepoStructure
// ---------------------------------------------------------------------------

describe("live-repo-engine deriveRepoStructure", () => {
  function linkDirectory(target, linkPath) {
    try {
      symlinkSync(target, linkPath, "junction");
      return true;
    } catch {
      try {
        symlinkSync(target, linkPath, "dir");
        return true;
      } catch {
        try {
          symlinkSync(target, linkPath);
          return true;
        } catch {
          return false;
        }
      }
    }
  }

  function linkFile(target, linkPath) {
    try {
      symlinkSync(target, linkPath, "file");
      return true;
    } catch {
      try {
        symlinkSync(target, linkPath);
        return true;
      } catch {
        return false;
      }
    }
  }

  function generateTree(workspace) {
    for (let i = 0; i < 5; i++) {
      workspace.write(`r${i}.txt`, `r${i}\n`);
    }
    for (let i = 0; i < 30; i++) {
      const pad = String(i).padStart(2, "0");
      workspace.write(`pkg/d${pad}/x.js`, `export const d${pad} = ${i};\n`);
    }
    for (let i = 0; i < 30; i++) {
      const pad = String(i).padStart(2, "0");
      workspace.write(`wide/f${pad}.txt`, `wide ${pad}\n`);
    }
    workspace.write("l1/l2/l3/l4/l5/l6/deep.txt", "deep\n");
  }

  it("skips ignored directories and normalizes separators", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-structure-",
      files: {
        "src/app.js": "export const app = 1;\n",
        "src/lib/util.mjs": "export const util = 1;\n",
        "node_modules/pkg/index.js": "x\n",
        ".zcode/vibe-debrief-state.json": "{}",
        ".git/config": "x",
        "dist/bundle.min.js": "x",
        "assets/logo.svg": "<svg/>"
      }
    });
    try {
      const structure = deriveRepoStructure(workspace.root);
      assert.equal(structure.rootDir, workspace.root);
      assert.equal(structure.truncated, false);
      assert.deepEqual(Object.keys(structure).sort(), ["dirs", "files", "rootDir", "truncated"]);
      const paths = structure.files.map((f) => f.relPath);
      assert.ok(paths.includes("src/app.js"), JSON.stringify(paths));
      assert.ok(!paths.some((p) => p.startsWith("node_modules/")), "node_modules must be skipped");
      assert.ok(!paths.some((p) => p.startsWith(".zcode/")), ".zcode runtime state must be skipped");
      assert.ok(!paths.some((p) => p.startsWith(".git/")), ".git must be skipped");
      assert.ok(!paths.includes("dist/bundle.min.js"), "*.min.js must be skipped");
      assert.ok(!structure.dirs.includes("node_modules"), "ignored dirs must not be listed");
      assert.ok(structure.dirs.includes("src/lib"), "nested dirs must be listed");
      assert.ok(
        structure.dirs.every((dir) => !dir.includes("\\")),
        `dirs must use forward slashes: ${JSON.stringify(structure.dirs)}`
      );
      const app = structure.files.find((f) => f.relPath === "src/app.js");
      assert.equal(app.name, "app.js");
      assert.equal(app.ext, ".js");
      assert.equal(app.dir, "src");
      assert.equal(typeof app.size, "number");
    } finally {
      workspace.cleanup();
    }
  });

  it("bounds the walk at four directory levels", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-depth-" });
    try {
      workspace.write("l1/l2/l3/shallow.js", "x\n");
      workspace.write("l1/l2/l3/l4/edge.js", "x\n");
      workspace.write("l1/l2/l3/l4/l5/deep.js", "x\n");
      const structure = deriveRepoStructure(workspace.root);
      const paths = structure.files.map((f) => f.relPath);
      assert.ok(paths.includes("l1/l2/l3/shallow.js"), JSON.stringify(paths));
      assert.ok(paths.includes("l1/l2/l3/l4/edge.js"), "edge.js at depth 5 must be listed");
      assert.ok(!paths.includes("l1/l2/l3/l4/l5/deep.js"), "depth beyond the cap must be ignored");
      assert.ok(structure.dirs.includes("l1/l2/l3/l4/l5"), "directory at depth 5 must be listed");
    } finally {
      workspace.cleanup();
    }
  });

  it("never follows directory links: a loop terminates without duplicate entries", (t) => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-loop-",
      files: { "a/x.js": "x\n" }
    });
    const loopLink = join(workspace.root, "a", "loop");
    const selfLink = join(workspace.root, "a", "self");
    let l1 = false;
    let l2 = false;
    try {
      l1 = linkDirectory(workspace.root, loopLink);
      l2 = linkDirectory(join(workspace.root, "a"), selfLink);
      if (!l1 || !l2) {
        t.skip("symlinks/junctions cannot be created on this host");
        return;
      }
      const structure = deriveRepoStructure(workspace.root);
      assert.deepEqual(structure.dirs, ["a"]);
      assert.deepEqual(structure.files.map((f) => f.relPath), ["a/x.js"]);
    } finally {
      if (l1) {
        try {
          unlinkSync(loopLink);
        } catch {}
      }
      if (l2) {
        try {
          unlinkSync(selfLink);
        } catch {}
      }
      workspace.cleanup();
    }
  });

  it("never reports entries reached through a link that leaves the workspace or through a file symlink", (t) => {
    const outside = createTempWorkspace({ prefix: "vibe-debrief-outside-", files: { "secret.txt": "secret\n" } });
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-extlink-",
      files: {
        "README.md": "# Readme\n",
        "docs/guide.md": "# Guide\n"
      }
    });
    const extLink = join(workspace.root, "docs", "ext");
    const fileLink = join(workspace.root, "docs", "readme.md");
    let lExt = false;
    let lFile = false;
    try {
      lExt = linkDirectory(outside.root, extLink);
      lFile = linkFile(join(workspace.root, "README.md"), fileLink);
      if (!lExt || !lFile) {
        t.skip("symlinks/junctions cannot be created on this host");
        return;
      }
      const structure = deriveRepoStructure(workspace.root);
      assert.deepEqual(structure.dirs, ["docs"]);
      assert.deepEqual(structure.files.map((f) => f.relPath), ["README.md", "docs/guide.md"]);
    } finally {
      if (lExt) {
        try {
          unlinkSync(extLink);
        } catch {}
      }
      if (lFile) {
        try {
          unlinkSync(fileLink);
        } catch {}
      }
      workspace.cleanup();
      outside.cleanup();
    }
  });

  it("skips dot-directories with the same rule as dot-files", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-dotdirs-",
      files: {
        ".github/workflows/ci.yml": "name: CI\n",
        ".husky/pre-commit": "exit 0\n",
        ".config/x.json": "{}\n",
        ".env": "SECRET=1\n",
        ".gitignore": "node_modules\n",
        "src/.hidden/a.js": "export const a = 1;\n",
        "src/app.js": "export const app = 1;\n",
        "node_modules/pkg/index.js": "1\n",
        "__pycache__/mod.pyc": "1\n",
        "dist/app.js": "1\n",
        "build/out.js": "1\n",
        "coverage/lcov.info": "1\n"
      }
    });
    try {
      const structure = deriveRepoStructure(workspace.root);
      assert.deepEqual(structure.dirs, ["src"]);
      assert.deepEqual(structure.files.map((f) => f.relPath), ["src/app.js"]);
      assert.equal(structure.truncated, false);
    } finally {
      workspace.cleanup();
    }
  });

  it("caps files in sorted depth-first order, keeps listing every directory, and ignores invalid cap values", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-filecap-" });
    try {
      generateTree(workspace);
      const def = deriveRepoStructure(workspace.root);
      const def2 = deriveRepoStructure(workspace.root);
      assert.deepEqual(def, def2);
      assert.equal(def.files.length, 65);
      assert.equal(def.dirs.length, 37);
      assert.equal(def.truncated, false);
      assert.deepEqual(def.dirs, [...def.dirs].sort());
      assert.deepEqual(def.files.map((f) => f.relPath), [...def.files.map((f) => f.relPath)].sort());

      const capped = deriveRepoStructure(workspace.root, { maxFiles: 10 });
      assert.equal(capped.files.length, 10);
      assert.equal(capped.dirs.length, 37);
      assert.equal(capped.truncated, true);
      const expectedFiles = Array.from({ length: 10 }, (_, i) => `pkg/d${String(i).padStart(2, "0")}/x.js`);
      assert.deepEqual(capped.files.map((f) => f.relPath), expectedFiles);

      for (const bad of [0, -1, NaN, "9"]) {
        assert.deepEqual(deriveRepoStructure(workspace.root, { maxFiles: bad }), def);
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("caps directories and does not walk the ones it stops listing", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-dircap-" });
    try {
      generateTree(workspace);
      const capped = deriveRepoStructure(workspace.root, { maxDirs: 3 });
      assert.deepEqual(capped.dirs, ["l1", "l1/l2", "l1/l2/l3"]);
      assert.deepEqual(capped.files.map((f) => f.relPath), ["r0.txt", "r1.txt", "r2.txt", "r3.txt", "r4.txt"]);
      assert.equal(capped.truncated, true);
    } finally {
      workspace.cleanup();
    }
  });

  it("caps entries per directory without hiding sibling directories", () => {
    const files = {
      "a.txt": "a\n",
      "src/app.js": "app\n"
    };
    for (let i = 0; i < 30; i++) {
      files[`wide/f${String(i).padStart(2, "0")}.txt`] = `${i}\n`;
    }
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-perdir-", files });
    try {
      const structure = deriveRepoStructure(workspace.root, { maxEntriesPerDir: 5 });
      assert.deepEqual(structure.dirs, ["src", "wide"]);
      const expectedWide = Array.from({ length: 5 }, (_, i) => `wide/f${String(i).padStart(2, "0")}.txt`);
      assert.deepEqual(structure.files.map((f) => f.relPath), ["a.txt", "src/app.js", ...expectedWide]);
      assert.equal(structure.truncated, true);
    } finally {
      workspace.cleanup();
    }
  });

  it("holds the default per-directory ceiling and refuses to raise it", () => {
    const files = {};
    for (let i = 0; i < 2001; i++) {
      files[`bulk/f${String(i).padStart(4, "0")}.txt`] = "x\n";
    }
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-bulk-", files });
    try {
      const def = deriveRepoStructure(workspace.root);
      const raised = deriveRepoStructure(workspace.root, { maxEntriesPerDir: 1e9 });
      assert.deepEqual(def, raised);
      assert.equal(def.files.length, 2000);
      assert.equal(def.files[0].relPath, "bulk/f0000.txt");
      assert.equal(def.files[1999].relPath, "bulk/f1999.txt");
      assert.equal(def.truncated, true);
    } finally {
      workspace.cleanup();
    }
  });

  it("returns an empty structure for an invalid, missing or non-directory root without scanning the working directory", () => {
    for (const bad of [null, undefined, "", 123, {}]) {
      assert.deepEqual(deriveRepoStructure(bad), {
        rootDir: null,
        dirs: [],
        files: [],
        truncated: false
      });
    }

    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-missing-",
      files: { "a.txt": "a\n" }
    });
    try {
      const missing = join(workspace.root, "does-not-exist");
      assert.deepEqual(deriveRepoStructure(missing), {
        rootDir: resolve(missing),
        dirs: [],
        files: [],
        truncated: false
      });

      const filePath = join(workspace.root, "a.txt");
      assert.deepEqual(deriveRepoStructure(filePath), {
        rootDir: resolve(filePath),
        dirs: [],
        files: [],
        truncated: false
      });
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// extractFileSymbols + classifyProjectType
// ---------------------------------------------------------------------------

describe("live-repo-engine symbol extraction", () => {
  it("extracts JS/TS exports, imports, functions and classes", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-symbols-",
      files: {
        "src/mod.mjs": [
          "import assert from 'node:assert/strict';",
          "import { join } from 'node:path';",
          "export const VERSION = 1;",
          "export function buildThing(input) { return input; }",
          "export class Thing {}",
          "export { helper as alias };",
          "function helper() {}",
          "class Base {}"
        ].join("\n")
      }
    });
    try {
      const symbols = extractFileSymbols(workspace.root, "src/mod.mjs");
      assert.ok(symbols.exports.includes("VERSION"), JSON.stringify(symbols.exports));
      assert.ok(symbols.exports.includes("buildThing"));
      assert.ok(symbols.exports.includes("Thing"));
      assert.ok(symbols.exports.includes("helper"), "export { helper as alias } must yield helper");
      assert.deepEqual(symbols.imports.map((i) => i.specifier), ["node:assert/strict", "node:path"]);
      assert.equal(symbols.imports[0].source, "src/mod.mjs");
      assert.ok(symbols.functions.includes("buildThing"));
      assert.ok(symbols.classes.includes("Base"));
    } finally {
      workspace.cleanup();
    }
  });

  it("returns the empty symbol shape for unknown languages and missing files", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-symbols2-",
      files: { "data/notes.txt": "hello" }
    });
    try {
      const emptyShape = { exports: [], imports: [], functions: [], classes: [] };
      assert.deepEqual(extractFileSymbols(workspace.root, "data/notes.txt"), emptyShape);
      assert.deepEqual(extractFileSymbols(workspace.root, "no/such/file.mjs"), emptyShape);
    } finally {
      workspace.cleanup();
    }
  });

  it("returns the empty symbol shape for escaping and option-like paths", () => {
    // Story 8.1: extractFileSymbols funnels through readLiveFile ->
    // resolveWorkspacePath, so escaping paths yield the empty shape instead
    // of leaking symbols (or throwing) for files outside the workspace.
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-outer-sym-"));
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-inner-sym-" });
    const emptyShape = { exports: [], imports: [], functions: [], classes: [] };
    try {
      writeFileSync(join(parent, "leak.js"), "export const secret = 1;\n", "utf8");
      for (const hostile of [
        "../leak.js",
        join("..", "leak.js"),
        "C:\\leak.js",
        "//srv/share/leak.js",
        "\\\\srv\\share\\leak.js",
        "-leak.js",
        "/etc/leak.js"
      ]) {
        assert.doesNotThrow(() => extractFileSymbols(workspace.root, hostile));
        assert.deepEqual(extractFileSymbols(workspace.root, hostile), emptyShape, `${hostile} must yield no symbols`);
      }
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
    }
  });

  it("extracts Python and Go symbols without throwing", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-symbols-py-",
      files: {
        "tools/script.py": ["import os", "from pathlib import Path", "def run(a):", "    return a", "class Job:", "    pass"].join("\n"),
        "cmd/main.go": ["package main", "", "func Run() {}", "func (r *Repo) Load() {}"].join("\n")
      }
    });
    try {
      assert.doesNotThrow(() => extractFileSymbols(workspace.root, "tools/script.py"));
      const py = extractFileSymbols(workspace.root, "tools/script.py");
      assert.deepEqual(py.functions, ["run"]);
      assert.deepEqual(py.classes, ["Job"]);
      assert.deepEqual(py.imports.map((i) => i.specifier).sort(), ["os", "pathlib"]);
      assert.ok(
        py.imports.every((i) => i.source === "tools/script.py"),
        `imports must carry the normalized source: ${JSON.stringify(py.imports)}`
      );

      assert.doesNotThrow(() => extractFileSymbols(workspace.root, "cmd/main.go"));
      const go = extractFileSymbols(workspace.root, "cmd/main.go");
      assert.deepEqual([...go.functions].sort(), ["Load", "Run"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("skips directory, binary, oversized and invalid-root path without aborting symbol extraction", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-symbols3-",
      files: {
        "src/keep.js": "import './dep.js';\nexport const keep = 1;\n",
        "src/dep.js": "export const dep = 1;\n"
      }
    });
    try {
      const emptyShape = { exports: [], imports: [], functions: [], classes: [] };

      // A directory is not a source file.
      assert.deepEqual(extractFileSymbols(workspace.root, "src"), emptyShape);

      // Binary and oversized files return the empty shape instead of decoded junk.
      writeFileSync(workspace.path("blob.js"), Buffer.from([0x61, 0x00, 0x62]));
      assert.deepEqual(extractFileSymbols(workspace.root, "blob.js"), emptyShape);
      writeFileSync(workspace.path("big.js"), Buffer.alloc(1024 * 1024 + 1, 0x61));
      assert.deepEqual(extractFileSymbols(workspace.root, "big.js"), emptyShape);

      // Invalid roots never throw.
      for (const badRoot of [null, undefined, "", 0, {}, []]) {
        assert.deepEqual(extractFileSymbols(badRoot, "src/keep.js"), emptyShape, `root ${String(badRoot)}`);
      }

      // A valid sibling still extracts after every bad input above.
      const kept = extractFileSymbols(workspace.root, "src/keep.js");
      assert.deepEqual(kept.exports, ["keep"]);
      assert.deepEqual(kept.imports, [{ specifier: "./dep.js", source: "src/keep.js" }]);
    } finally {
      workspace.cleanup();
    }
  });
});

describe("live-repo-engine classifyProjectType", () => {
  it("reports unknown/none for an empty workspace", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-type-empty-" });
    try {
      assert.deepEqual(classifyProjectType(workspace.root), {
        language: "unknown",
        framework: "none",
        buildTool: "none",
        packageManager: "none"
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("detects a React + Vite + pnpm JavaScript project", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-type-react-",
      files: {
        "package.json": JSON.stringify({ dependencies: { react: "^19.0.0" } }),
        "vite.config.js": "export default {};",
        "pnpm-lock.yaml": "lockfileVersion: 9"
      }
    });
    try {
      assert.deepEqual(classifyProjectType(workspace.root), {
        language: "javascript",
        framework: "react",
        buildTool: "vite",
        packageManager: "pnpm"
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("falls back to tsc + npm and to yarn when lockfiles differ", () => {
    const tsWorkspace = createTempWorkspace({
      prefix: "vibe-debrief-type-ts-",
      files: {
        "package.json": JSON.stringify({ devDependencies: { typescript: "^5.0.0" } }),
        "package-lock.json": "{}"
      }
    });
    const yarnWorkspace = createTempWorkspace({
      prefix: "vibe-debrief-type-yarn-",
      files: { "package.json": JSON.stringify({ dependencies: { express: "^4" } }), "yarn.lock": "" }
    });
    try {
      const ts = classifyProjectType(tsWorkspace.root);
      assert.equal(ts.buildTool, "tsc");
      assert.equal(ts.packageManager, "npm");
      const yarn = classifyProjectType(yarnWorkspace.root);
      assert.equal(yarn.framework, "express");
      assert.equal(yarn.packageManager, "yarn");
    } finally {
      tsWorkspace.cleanup();
      yarnWorkspace.cleanup();
    }
  });

  it("survives a malformed package.json and combines other ecosystems", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-type-mixed-",
      files: {
        "package.json": "{ not json",
        "requirements.txt": "flask",
        "go.mod": "module x",
        "Cargo.toml": "[package]"
      }
    });
    try {
      const result = classifyProjectType(workspace.root);
      assert.equal(result.language, "javascript+python+go+rust");
      assert.equal(result.framework, "none");
      assert.equal(result.packageManager, "npm");
    } finally {
      workspace.cleanup();
    }
  });

  it("classifies a Python-only workspace", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-type-py-", files: { "pyproject.toml": "[project]" } });
    try {
      assert.equal(classifyProjectType(workspace.root).language, "python");
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// scanImportGraph
// ---------------------------------------------------------------------------

describe("live-repo-engine scanImportGraph", () => {
  it("resolves relative specifiers and records bare specifiers", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph-",
      files: {
        "src/index.js": [
          "import { helper } from './lib/util.js';",
          "import fs from 'node:fs';",
          "const other = require('./other.mjs');",
          "import missing from './does-not-exist.js';"
        ].join("\n"),
        "src/lib/util.js": "export function helper() {}\n",
        "src/other.mjs": "export const other = 1;\n"
      }
    });
    try {
      const { adjacency, reverseEdges } = scanImportGraph(workspace.root, {
        filePaths: ["src/index.js", "src/lib/util.js", "src/other.mjs"]
      });
      const edges = [...adjacency.get("src/index.js")];
      assert.ok(edges.includes("src/lib/util.js"), JSON.stringify(edges));
      assert.ok(edges.includes("src/other.mjs"), JSON.stringify(edges));
      assert.ok(edges.includes("node_modules:node:fs"), JSON.stringify(edges));
      assert.ok(!edges.some((e) => e.includes("does-not-exist")), "unresolvable specifiers must be dropped");
      assert.deepEqual([...reverseEdges.get("src/lib/util.js")], ["src/index.js"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("normalizes filePaths through containment and skips escaping entries", () => {
    // Story 8.1: graph nodes must be forward-slash workspace-relative keys.
    // "./src/index.js" (and "src\\index.js" on win32) collapse onto
    // "src/index.js"; `..`, absolute, UNC and leading-dash entries produce no
    // nodes and never read outside the workspace.
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-outer-graph-"));
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph-guard-",
      files: { "src/index.js": "import u from './lib/util.js';\n", "src/lib/util.js": "export const u = 1;\n" }
    });
    try {
      writeFileSync(join(parent, "out.js"), "import leaked from './x.js';\n", "utf8");
      const escaped = join("..", "out.js");
      const spellings = ["./src/index.js"];
      if (process.platform === "win32") spellings.push("src\\index.js");
      const { adjacency } = scanImportGraph(workspace.root, {
        filePaths: [...spellings, escaped, "C:\\out.js", "//srv/share/out.js", "-opt.js"]
      });
      assert.deepEqual([...adjacency.keys()], ["src/index.js"], "spellings must collapse to one normalized node");
      assert.ok([...(adjacency.get("src/index.js") || [])].includes("src/lib/util.js"));
      assert.ok(
        ![...adjacency.keys(), ...[...adjacency.values()].flatMap((s) => [...s])].some((k) => k.includes("out.js")),
        "escaping paths must not appear anywhere in the graph"
      );
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
    }
  });

  it("scans source files from the repo structure when no list is given, honoring maxFiles", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph2-",
      files: {
        "src/a.js": "import './b.js';\n",
        "src/b.js": "import './a.js';\n",
        "src/c.js": "import './a.js';\n",
        "README.md": "not code"
      }
    });
    try {
      const full = scanImportGraph(workspace.root);
      assert.ok(full.adjacency.has("src/a.js"), JSON.stringify([...full.adjacency.keys()]));
      assert.ok(!full.adjacency.has("README.md"));
      const capped = scanImportGraph(workspace.root, { maxFiles: 1 });
      assert.ok(capped.adjacency.size <= 1, `maxFiles must bound scanned files, got ${capped.adjacency.size}`);
    } finally {
      workspace.cleanup();
    }
  });

  it("resolves a bare directory import to its index file", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph3-",
      files: {
        "src/index.js": "import { z } from './sub';\n",
        "src/sub/index.js": "export const z = 1;\n"
      }
    });
    try {
      const { adjacency, reverseEdges } = scanImportGraph(workspace.root, { filePaths: ["src/index.js"] });
      assert.deepEqual([...(adjacency.get("src/index.js") || [])], ["src/sub/index.js"]);
      assert.deepEqual([...reverseEdges.get("src/sub/index.js")], ["src/index.js"]);
      assert.ok(!adjacency.has("src/sub"), "a directory must never be a graph node");
    } finally {
      workspace.cleanup();
    }
  });

  it("resolves directory imports across index extensions and ignores a directory without one", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph-index-",
      files: {
        "index.js": ["import './sub-mjs';", "import './sub-ts';", "import './empty-dir';", "import './';"].join("\n"),
        "sub-mjs/index.mjs": "export const m = 1;\n",
        "sub-ts/index.ts": "export const t = 1;\n",
        "empty-dir/readme.txt": "no index file here\n"
      }
    });
    try {
      const { adjacency } = scanImportGraph(workspace.root, { filePaths: ["index.js"] });
      const edges = [...(adjacency.get("index.js") || [])].sort();
      assert.ok(edges.includes("sub-mjs/index.mjs"), JSON.stringify(edges));
      assert.ok(edges.includes("sub-ts/index.ts"), JSON.stringify(edges));
      assert.ok(edges.includes("index.js"), `"./" must resolve inside the root, got ${JSON.stringify(edges)}`);
      assert.ok(
        !edges.some((e) => e === "empty-dir" || e === "" || e.startsWith("/")),
        `directories and root-absolute paths must never be edges: ${JSON.stringify(edges)}`
      );
      assert.ok(!adjacency.has("empty-dir"));
    } finally {
      workspace.cleanup();
    }
  });

  it("skips mixed bad inputs without aborting the scan and keeps the valid file's edges", () => {
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-graph-bad-outside-"));
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph-bad-",
      files: {
        "src/index.js": "import './b.js';\n",
        "src/b.js": "export const b = 1;\n",
        "src/dir/keep.js": "export const k = 1;\n"
      }
    });
    try {
      writeFileSync(workspace.path("blob.js"), Buffer.from([0x00, 0x01, 0x02]));
      writeFileSync(workspace.path("big.js"), Buffer.alloc(1024 * 1024 + 1, 0x61));
      writeFileSync(join(parent, "out.js"), "import './x.js';\n");
      let result;
      assert.doesNotThrow(() => {
        result = scanImportGraph(workspace.root, {
          filePaths: [
            "src/index.js",
            "src/dir",
            "blob.js",
            "big.js",
            "missing.js",
            join("..", "out.js"),
            null
          ]
        });
      });
      const edges = [...(result.adjacency.get("src/index.js") || [])];
      assert.deepEqual(edges, ["src/b.js"], JSON.stringify(edges));
      for (const bad of ["src/dir", "blob.js", "big.js", "missing.js", "out.js"]) {
        assert.ok(!result.adjacency.has(bad), `${bad} must not become a node`);
      }
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
    }
  });

  it("returns empty maps for an invalid root or non-array filePaths without throwing", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph-args-",
      files: { "a.js": "import './b.js';\n", "b.js": "export const b = 1;\n" }
    });
    try {
      for (const badRoot of [null, undefined, "", 0, {}, []]) {
        const empty = scanImportGraph(badRoot, { filePaths: ["a.js"] });
        assert.equal(empty.adjacency.size, 0, `root ${String(badRoot)}`);
        assert.equal(empty.reverseEdges.size, 0, `root ${String(badRoot)}`);
      }
      for (const badFilePaths of ["a.js", {}, 42, true]) {
        const empty = scanImportGraph(workspace.root, { filePaths: badFilePaths });
        assert.equal(empty.adjacency.size, 0, `filePaths ${String(badFilePaths)}`);
        assert.equal(empty.reverseEdges.size, 0, `filePaths ${String(badFilePaths)}`);
      }
      assert.doesNotThrow(() => scanImportGraph(workspace.root, null));
      assert.ok(scanImportGraph(workspace.root, null).adjacency instanceof Map);
      assert.doesNotThrow(() => scanImportGraph(workspace.root, { filePaths: ["a.js"], maxFiles: "many" }));
    } finally {
      workspace.cleanup();
    }
  });

  it("returns empty maps for an empty file list", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-graph4-" });
    try {
      const { adjacency, reverseEdges } = scanImportGraph(workspace.root, { filePaths: [] });
      assert.equal(adjacency.size, 0);
      assert.equal(reverseEdges.size, 0);
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Module purity guard
// ---------------------------------------------------------------------------

describe("live-repo-engine purity", () => {
  it("never writes to stdout or stderr while reading a repository", () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "export const a = 1;\n" } });
    const stdoutChunks = [];
    const stderrChunks = [];
    const originalStdoutWrite = process.stdout.write;
    const originalStderrWrite = process.stderr.write;
    process.stdout.write = (chunk) => {
      stdoutChunks.push(String(chunk));
      return true;
    };
    process.stderr.write = (chunk) => {
      stderrChunks.push(String(chunk));
      return true;
    };
    try {
      getGitStatus(repo.root);
      getFileBlobSha(repo.root, "a.js");
      batchGetBlobShas(repo.root, ["a.js"]);
      buildChangeTimeline(repo.root);
      deriveRepoStructure(repo.root);
      scanImportGraph(repo.root);
      computeFreshnessLock(repo.root, { "a.js": "1" });
      assert.deepEqual(stdoutChunks, [], "the engine must never write to stdout");
      assert.deepEqual(stderrChunks, [], "the engine must never write to stderr");
    } finally {
      process.stdout.write = originalStdoutWrite;
      process.stderr.write = originalStderrWrite;
      repo.cleanup();
    }
  });
});
