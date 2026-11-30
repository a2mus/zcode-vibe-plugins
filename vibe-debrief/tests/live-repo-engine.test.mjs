import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  batchGetBlobShas,
  buildChangeTimeline,
  classifyProjectType,
  computeFreshnessLock,
  detectFileChanges,
  deriveRepoStructure,
  extractFileSymbols,
  getGitDiff,
  getGitStatus,
  getFileBlobSha,
  readLiveFile,
  scanImportGraph
} from "../scripts/live-repo-engine.mjs";
import { createTempWorkspace, withEnv } from "./helpers.mjs";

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

const ISOLATED_GIT_ENV = {
  // Ignore the developer's global/system config so identity and hooks cannot
  // leak into (or break) the temp repos these tests create.
  GIT_CONFIG_GLOBAL: join(tmpdir(), "vibe-debrief-missing-gitconfig"),
  GIT_CONFIG_SYSTEM: join(tmpdir(), "vibe-debrief-missing-gitconfig"),
  GIT_TERMINAL_PROMPT: "0"
};

function runGit(cwd, args, env = {}) {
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
function createTempGitWorkspace({ prefix = "vibe-debrief-repo-", files = {}, commit = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const workspace = {
    root,
    write(relativePath, content = "") {
      const target = join(root, relativePath);
      mkdirSync(join(target, ".."), { recursive: true });
      writeFileSync(target, content, "utf8");
      return target;
    },
    git(args, env = {}) {
      return runGit(root, args, env);
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const init = workspace.git(["init", "-q", "-b", "main"]);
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

  it("keeps an unborn repository usable and falls back to the HEAD label", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      repo.write("only.txt", "content\n");
      const status = getGitStatus(repo.root);
      assert.notEqual(status, null, "an unborn repository must still report status");
      assert.equal(status.branch, "HEAD", "unborn HEAD has no branch name yet");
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

  it("TODO: maps a staged rename to the new path without emitting a phantom entry", {
    skip: needsGit,
    // parsePorcelain assumes "R  orig\0new" but `git status --porcelain=v1 -z`
    // emits "R  new\0orig", so relPath/origPath are swapped and the original
    // path chunk is then re-parsed as a garbage entry.
    // Review finding: "Live repo engine ... parsePorcelain gets the rename
    // order backwards" (scripts/live-repo-engine.mjs:83-103). Reproduced on
    // win32 with git 2.56: raw porcelain "R  new.txt\0old.txt\0" parsed as
    // [{xy:"R ",relPath:"old.txt",origPath:"new.txt"},{xy:"ol",relPath:".txt"}].
    todo: "Requires engine fix from review"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "old.txt": "1\n" } });
    try {
      repo.write("new.txt", "1\n");
      assert.equal(repo.git(["rm", "-q", "--cached", "old.txt"]).status, 0);
      assert.equal(repo.git(["add", "new.txt"]).status, 0);
      const files = getGitStatus(repo.root).files;
      assert.equal(files.length, 1, `expected one rename entry, got ${JSON.stringify(files)}`);
      assert.equal(files[0].relPath, "new.txt");
      assert.equal(files[0].origPath, "old.txt");
    } finally {
      repo.cleanup();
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

  it("TODO: rejects an option-like baseRef instead of letting git write a file", {
    // getGitDiff pushes baseRef with no `--` separator and no leading-dash
    // check, so `--output=<file>` reaches git as an option.
    // Review finding: "getGitDiff passes the caller-supplied baseRef straight
    // to git with no `--` separator" (scripts/live-repo-engine.mjs:150-157).
    // Reproduced on win32: getGitDiff(root,{baseRef:"--output=inject.txt"})
    // returned {files:[],raw:""} and created <root>/inject.txt.
    skip: needsGit,
    todo: "Requires engine fix from review"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      repo.write("a.txt", "one\ntwo\n");
      getGitDiff(repo.root, { baseRef: "--output=injected-diff.txt" });
      assert.equal(
        existsSync(join(repo.root, "injected-diff.txt")),
        false,
        "an option-like ref must never create a file in the workspace"
      );
    } finally {
      repo.cleanup();
    }
  });

  it("TODO: reports a renamed path once, as a usable workspace-relative path", {
    skip: needsGit,
    // `--numstat --raw` without `-z` emits both a raw rename line (3 tab
    // fields) and a numstat "old => new" line, and both pass the parser's
    // 3-field check, so renames arrive twice with unusable path text.
    // Review finding: "getGitDiff runs --numstat --raw together ... the raw
    // line is pushed as a bogus numstat entry"
    // (scripts/live-repo-engine.mjs:150-172). Reproduced on win32: files
    // contained {path:"src/c.mjs"} and {path:"src/{b.mjs => c.mjs}"}.
    todo: "Requires engine fix from review"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "src/b.txt": "same\n" } });
    try {
      assert.equal(repo.git(["mv", "src/b.txt", "src/c.txt"]).status, 0);
      const diff = getGitDiff(repo.root, { staged: true });
      const paths = diff.files.map((entry) => entry.path);
      assert.deepEqual(paths, ["src/c.txt"], `expected one clean rename entry, got ${JSON.stringify(paths)}`);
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

  it("never throws for a leading-dash path and never reads outside the workspace", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-dash-",
      files: { "-dash.txt": "dash\n" }
    });
    try {
      const sha = getFileBlobSha(workspace.root, "-dash.txt");
      assert.ok(sha === null || HEX_SHA.test(sha), `sha must be null or a hex digest, got ${sha}`);
      assert.equal(existsSync(join(workspace.root, "injected.txt")), false, "no file may be created by git options");
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: resolves a workspace-relative path that contains spaces", {
    // runGit joins argv with spaces and hands the string to execSync, so
    // "sp ace.txt" is split into two arguments, git fails, and the catch
    // returns null. The sibling runGitFull (spawnSync + argv array) is safe.
    // Review finding: "runGit builds a shell command by joining args with
    // spaces" (scripts/live-repo-engine.mjs:35-48; getFileBlobSha:185-190).
    // Reproduced on win32 with git 2.56: getFileBlobSha(root,"sp ace.txt")
    // -> null while `git hash-object -- "sp ace.txt"` -> a valid SHA.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-space-",
      files: { "sp ace.txt": "hello\n" }
    });
    try {
      assert.equal(getFileBlobSha(workspace.root, "sp ace.txt"), "ce013625030ba8dba906f756967f9e9ca394464a");
      assert.equal(readLiveFile(workspace.root, "sp ace.txt").blobSha, "ce013625030ba8dba906f756967f9e9ca394464a");
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: refuses to hash a path that escapes the workspace root", {
    // getFileBlobSha/readLiveFile call resolve(workspaceRoot, relPath) with no
    // containment check, so absolute, drive-letter and `..` paths are probed
    // and hashed. mcp-server.mjs:1266/:1286 forwards args.filePath directly.
    // Review finding: "readLiveFile and getFileBlobSha only call resolve(...)
    // with no containment check" (scripts/live-repo-engine.mjs:185-190,
    // 196-208, 421-423). Reproduced on win32: getFileBlobSha(root,
    // "../outside-probe.txt") returned a SHA for a file outside the root.
    todo: "Requires engine fix from review"
  }, () => {
    const parent = mkdtempSync(join(tmpdir(), "vibe-debrief-outer-"));
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-inner-", files: {} });
    try {
      const secret = join(parent, "outside-secret.txt");
      writeFileSync(secret, "hello\n", "utf8");
      const escaped = join("..", "outside-secret.txt");
      assert.equal(getFileBlobSha(workspace.root, escaped), null, "a `..` path must not be hashed");
      assert.equal(readLiveFile(workspace.root, escaped).exists, false, "a `..` path must not be read");
      assert.equal(getFileBlobSha(workspace.root, secret), null, "an absolute path must not be hashed");
    } finally {
      rmSync(parent, { recursive: true, force: true });
      workspace.cleanup();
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
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: returns a null-content read instead of throwing on a directory", {
    // readLiveFile guards only with existsSync (true for directories) and then
    // readFileSync(dir,"utf8") throws EISDIR. extractFileSymbols
    // (scripts/live-repo-engine.mjs:422) and the scanImportGraph loop (:611)
    // call it with no catch, so one directory aborts the whole scan.
    // Review finding: "readLiveFile throws on directories and unreadable
    // files" (scripts/live-repo-engine.mjs:196-208). Reproduced on win32:
    // readLiveFile(root,"lib") -> throws EISDIR.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-eisdir-", files: { "lib/keep.js": "x\n" } });
    try {
      assert.doesNotThrow(() => readLiveFile(workspace.root, "lib"));
      assert.equal(readLiveFile(workspace.root, "lib").content, null);
    } finally {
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

  it("maps tracked paths to their staged index SHA", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/a.js": "a\n", "src/b.js": "b\n" } });
    try {
      const map = batchGetBlobShas(repo.root, ["src/a.js", "src/b.js"]);
      assert.equal(map.size, 2);
      assert.equal(map.get("src/a.js"), repo.git(["rev-parse", "HEAD:src/a.js"]).stdout.trim());
      assert.match(map.get("src/b.js"), HEX_SHA);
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

  it("TODO: keeps a file fresh when only the working tree was edited", {
    // batchGetBlobShas reads `git ls-files -s` (staged index) while the SHAs
    // stored by ratify/clear-fog come from `git hash-object` (working tree).
    // An unstaged edit therefore looks unchanged, and an untracked file is
    // never in the map so it always looks stale.
    // Review finding: "batchGetBlobShas uses git ls-files -s ... while
    // getFileBlobSha uses git hash-object"
    // (scripts/live-repo-engine.mjs:215-233, 265-281). Reproduced on win32:
    // checkFreshnessGate/detectFileChanges reported fresh/unchanged after an
    // unstaged edit of a tracked file.
    skip: needsGit,
    todo: "Requires engine fix from review"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const before = getFileBlobSha(repo.root, "a.txt");
      repo.write("a.txt", "one\ntwo\nthree\n");
      const result = detectFileChanges(repo.root, { "a.txt": before });
      assert.deepEqual(result.changed, ["a.txt"], "an unstaged edit must count as changed");
      assert.equal(result.stale, true);
    } finally {
      repo.cleanup();
    }
  });

  it("TODO: reports an untracked file as fresh when its content is unchanged", {
    skip: needsGit,
    // See the note above: untracked paths are absent from `git ls-files -s`.
    // Review finding: "An untracked file is never in the map, so it is always
    // reported as changed or stale" (scripts/live-repo-engine.mjs:215-233).
    todo: "Requires engine fix from review"
  }, () => {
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

  it("TODO: keys batch SHAs by the full path when names contain spaces", {
    skip: needsGit,
    // Two independent causes: runGit shell-splits the pathspec, and the
    // output parser uses split(/\s+/)[3] instead of a TAB/NUL split.
    // Review finding: "Output is also parsed with split(/\\s+/) and no -z, so
    // paths with spaces ... never match"
    // (scripts/live-repo-engine.mjs:227-229). Reproduced on win32: the map
    // never contained "sp ace.txt".
    todo: "Requires engine fix from review"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "sp ace.txt": "one\n" } });
    try {
      const map = batchGetBlobShas(repo.root, ["sp ace.txt"]);
      assert.equal(map.get("sp ace.txt"), repo.git(["rev-parse", "HEAD:sp ace.txt"]).stdout.trim());
    } finally {
      repo.cleanup();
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
});

// ---------------------------------------------------------------------------
// buildChangeTimeline
// ---------------------------------------------------------------------------

describe("live-repo-engine buildChangeTimeline", () => {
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

  it("TODO: attaches each commit's changed files and aggregates the file timeline", {
    // The parser splits the log on "\n\n", but `git log --name-only` puts the
    // blank line between a commit header and its file list, not between
    // commits. So a commit's files land in the next block and are dropped.
    // Not in the review list; reproduced on win32 with git 2.56: one commit
    // touching a.js and docs/b.md parsed to
    // commits:[{subject:"initial commit",files:[]}] and fileTimeline:[].
    skip: needsGit,
    todo: "Requires engine fix from review (log block split drops file lists)"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n", "docs/b.md": "x\n" } });
    try {
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.deepEqual([...timeline.commits[0].files].sort(), ["a.js", "docs/b.md"]);
      const counts = Object.fromEntries(timeline.fileTimeline.map((e) => [e.relPath, e.commitCount]));
      assert.deepEqual(counts, { "a.js": 1, "docs/b.md": 1 });
      assert.deepEqual(timeline.fileTimeline[0].authors, ["Vibe Debrief Tests"]);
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

  it("TODO: reports every commit in a multi-commit history", {
    // Blocks are split on "\n\n", but `git log --format=... --name-only`
    // inserts the blank line between a commit header and its file list, not
    // between commits. Only the newest commit survives parsing, and the
    // dropped headers leak into fileTimeline as bogus relPaths.
    // Not in the review list; found while writing these tests. Reproduced on
    // win32 with git 2.56: two commits ("second" touching a.js/c.js, "first"
    // touching a.js/b.js) parsed to commits:[{subject:"second",files:[]}] and
    // a fileTimeline containing raw NUL-separated header lines.
    skip: needsGit,
    todo: "Requires engine fix from review (log block split drops commits)"
  }, () => {
    const repo = createTempGitWorkspace({ files: { "a.js": "1\n", "b.js": "1\n" } });
    try {
      repo.write("a.js", "2\n");
      repo.write("c.js", "1\n");
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(
        repo.git(["commit", "-qm", "second"], {
          GIT_AUTHOR_DATE: "2026-01-06T11:00:00+00:00",
          GIT_COMMITTER_DATE: "2026-01-06T11:00:00+00:00"
        }).status,
        0
      );
      const timeline = buildChangeTimeline(repo.root, { sinceDays: 3650 });
      assert.deepEqual(timeline.commits.map((c) => c.subject), ["second", "first"]);
      assert.deepEqual(timeline.commits[1].files.sort(), ["a.js", "b.js"]);
      for (const entry of timeline.fileTimeline) {
        assert.ok(!entry.relPath.includes("\0"), `bogus timeline entry: ${entry.relPath}`);
      }
    } finally {
      repo.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// deriveRepoStructure
// ---------------------------------------------------------------------------

describe("live-repo-engine deriveRepoStructure", () => {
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
      workspace.write("l1/l2/l3/l4/l5/deep.js", "x\n");
      const paths = deriveRepoStructure(workspace.root).files.map((f) => f.relPath);
      assert.ok(paths.includes("l1/l2/l3/shallow.js"), JSON.stringify(paths));
      assert.ok(!paths.includes("l1/l2/l3/l4/l5/deep.js"), "depth beyond the cap must be ignored");
    } finally {
      workspace.cleanup();
    }
  });

  it("terminates on a link-heavy tree without duplicating the entry list forever", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-links-", files: { "real/x.js": "x\n" } });
    try {
      let linked = false;
      try {
        symlinkSync(join(workspace.root, "real"), join(workspace.root, "mirror"), "junction");
        linked = true;
      } catch {
        try {
          symlinkSync(join(workspace.root, "real"), join(workspace.root, "mirror"));
          linked = true;
        } catch {
          linked = false;
        }
      }
      const structure = deriveRepoStructure(workspace.root);
      assert.ok(Array.isArray(structure.dirs) && Array.isArray(structure.files));
      if (linked) {
        assert.ok(structure.files.some((f) => f.relPath === "real/x.js"));
      }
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

  it("TODO: extracts Python and Go symbols without throwing", {
    // `let m` is declared inside the JavaScript case block
    // (scripts/live-repo-engine.mjs:440), so the Python (:471/:477/:481) and
    // Go (:488) loops assign to an undeclared binding. ESM is strict mode, so
    // every .py and .go read throws ReferenceError and aborts the caller loop.
    // Not in the review list; found by running these tests on win32:
    // extractFileSymbols(root, "tools/script.py") ->
    // "ReferenceError: m is not defined at extractFileSymbols
    // (scripts/live-repo-engine.mjs:471:17)".
    todo: "Requires engine fix from review (undeclared regex cursor in py/go)"
  }, () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-symbols-py-",
      files: {
        "tools/script.py": ["import os", "from pathlib import Path", "def run(a):", "    return a", "class Job:", "    pass"].join("\n"),
        "cmd/main.go": ["package main", "", "func Run() {}", "func (r *Repo) Load() {}"].join("\n")
      }
    });
    try {
      const py = extractFileSymbols(workspace.root, "tools/script.py");
      assert.deepEqual(py.functions, ["run"]);
      assert.deepEqual(py.classes, ["Job"]);
      assert.deepEqual(py.imports.map((i) => i.specifier).sort(), ["os", "pathlib"]);

      const go = extractFileSymbols(workspace.root, "cmd/main.go");
      assert.deepEqual([...go.functions].sort(), ["Load", "Run"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: skips an unreadable path instead of aborting symbol extraction", {
    // extractFileSymbols -> readLiveFile has no try/catch around readFileSync
    // and no isFile() check. Review finding: "readLiveFile throws on
    // directories ... Callers do not catch this"
    // (scripts/live-repo-engine.mjs:196-208, 421-423).
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-symbols3-", files: { "src/keep.js": "x\n" } });
    try {
      assert.doesNotThrow(() => extractFileSymbols(workspace.root, "src"));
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

  it("TODO: resolves a bare directory import to its index file", {
    // Candidate extensions are tried in order starting with "", so a directory
    // named like the specifier wins before ./dir/index.js.
    // Review finding: "Directory accepted as an import target ... a specifier
    // like ./dir matches the directory" (scripts/live-repo-engine.mjs:634).
    // Reproduced on win32: `import { z } from './sub'` produced the edge to
    // "sub" (the directory), never "sub/index.js".
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-graph3-",
      files: {
        "src/index.js": "import { z } from './sub';\n",
        "src/sub/index.js": "export const z = 1;\n"
      }
    });
    try {
      const { adjacency } = scanImportGraph(workspace.root, { filePaths: ["src/index.js"] });
      assert.deepEqual([...(adjacency.get("src/index.js") || [])], ["src/sub/index.js"]);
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
