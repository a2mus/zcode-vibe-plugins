/**
 * VibeCompass Live-Repo Engine — Zero-AI-chat git/file grounding.
 *
 * Pure functions that read git status, diffs, file contents, and blob SHAs
 * directly from disk. Every exported function accepts an explicit workspaceRoot
 * parameter. Git runs through shell-free `spawnSync` argument vectors scoped to
 * that root via `cwd`, and every path-taking export funnels through
 * `resolveWorkspacePath` so escaping paths are refused before any disk or git
 * access. No function touches
 * stdin/stdout, process.cwd(), or process.env (except for git path resolution).
 *
 * This module satisfies FR-6 (zero-AI-chat grounding), FR-7 (file+line proof),
 * FR-9 (git-hash freshness lock), and FR-10 (repo-anchored auto-derivation).
 *
 * Tier 0 latency target: <10ms for git status + blob SHA hot-path reads.
 */

import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Internal helpers — git subprocess with strict workspace cwd
// ---------------------------------------------------------------------------

/**
 * Resolve the git executable. Defaults to `git`, which `spawnSync` looks up on
 * PATH without a shell; set GIT_PATH to point at a specific binary.
 */
function gitPath() {
  return process.env.GIT_PATH || "git";
}

const DEFAULT_MAX_BUFFER = 64 * 1024 * 1024;

/**
 * Run git with an argument vector (never a shell string) and return the full
 * result: { ok, stdout, stderr, status, errorCode, signal }. `input` is piped
 * to stdin when given. `errorCode` distinguishes spawn/buffer/timeout failures
 * ("ENOENT", "ENOBUFS", "ETIMEDOUT", ...) from a clean non-zero exit, where it
 * is null and `status` carries the exit code.
 *
 * @param {string} workspaceRoot
 * @param {string[]} args
 * @param {string|Buffer|undefined} [input]
 * @param {{ maxBuffer?: number }} [options]
 */
function runGitFull(workspaceRoot, args, input, options = {}) {
  let maxBuffer = DEFAULT_MAX_BUFFER;
  if (typeof options?.maxBuffer === "number" && Number.isSafeInteger(options.maxBuffer) && options.maxBuffer > 0) {
    maxBuffer = Math.min(options.maxBuffer, DEFAULT_MAX_BUFFER);
  }
  try {
    const result = spawnSync(gitPath(), args, {
      cwd: resolve(workspaceRoot),
      encoding: "utf8",
      input: input === undefined ? undefined : String(input),
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      timeout: 8000,
      windowsHide: true,
      maxBuffer
    });
    return {
      ok: !result.error && result.status === 0,
      stdout: String(result.stdout || "").trimEnd(),
      stderr: String(result.stderr || "").trimEnd(),
      status: result.status ?? null,
      errorCode: result.error?.code || null,
      signal: result.signal || null
    };
  } catch (error) {
    return {
      ok: false,
      stdout: "",
      stderr: "",
      status: null,
      errorCode: error?.code || "SPAWN_FAILED",
      signal: null
    };
  }
}

/**
 * Run a git command inside `workspaceRoot` and return trimmed stdout, or null
 * if the command fails (non-zero exit, not a git repo, etc.).
 */
function runGit(workspaceRoot, args, input) {
  const result = runGitFull(workspaceRoot, args, input);
  return result.ok ? result.stdout : null;
}

/**
 * Validate a caller-supplied workspace-relative path — or, with the opt-in
 * `{ allowAbsolute: true }` third argument (used by the PostToolUse hook,
 * whose payloads carry absolute tool_input paths), an absolute path —
 * against `workspaceRoot`. Returns { rel, abs } (rel uses forward slashes)
 * or null when the path is not a plain path strictly inside the workspace:
 * absolute, drive-letter, drive-relative, UNC, `..` escape, NUL bytes, or a
 * leading dash are all refused. The 2-argument form keeps the Epic 8.1
 * relative-only contract unchanged.
 */
// Realpath of each workspace root seen this process. The root's own realpath
// never changes during a session, and resolving it per call would cost a
// syscall on every path check.
const realpathRootCache = new Map();

/** Cached realpathSync(root); null when the root cannot be resolved. */
function getCachedRealpathRoot(root) {
  let realRoot = realpathRootCache.get(root);
  if (realRoot === undefined) {
    try {
      realRoot = realpathSync(root);
    } catch {
      realRoot = null;
    }
    if (realpathRootCache.size > 64) realpathRootCache.clear();
    realpathRootCache.set(root, realRoot);
  }
  return realRoot;
}

/**
 * A resolve()-against-root result is escaping when it is empty (the workspace
 * root itself), absolute, drive-qualified (cross-drive on Windows —
 * path.relative() returns an absolute path when the target sits on another
 * drive), or climbs out with `..`.
 */
function isEscapingRel(rel) {
  return !rel || isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || /^\.\.(?:[\\/]|$)/.test(rel);
}

// Windows drive-relative paths ("C:win.ini") resolve against hidden
// per-drive CWD state on Windows and are foreign strings elsewhere, and
// UNC / extended-device prefixes ("\\server\share", "//server/share",
// "\\?\C:\Windows\win.ini") name machines rather than workspace files.
// Both are refused on every platform before any resolution.
const DRIVE_RELATIVE_RE = /^[a-zA-Z]:(?![\\/])/;
const UNC_PREFIX_RE = /^(?:\\\\|\/\/)/;

export function resolveWorkspacePath(workspaceRoot, relPath, options = {}) {
  const allowAbsolute = options?.allowAbsolute === true;
  if (typeof workspaceRoot !== "string" || workspaceRoot === "") return null;
  if (typeof relPath !== "string" || relPath === "" || relPath.includes("\0")) return null;
  if (DRIVE_RELATIVE_RE.test(relPath) || UNC_PREFIX_RE.test(relPath)) return null;
  if (relPath.startsWith("-")) return null;
  const root = resolve(workspaceRoot);
  const driveQualified = /^[a-zA-Z]:[\\/]/.test(relPath);
  let abs;
  if (isAbsolute(relPath) || driveQualified) {
    if (!allowAbsolute) return null;
    if (process.platform === "win32") {
      // A drive-less "/x" or "\x" resolves against the process drive —
      // hidden cwd state, so refuse instead of trusting it. Drive-qualified
      // paths proceed to the containment check below.
      if (!driveQualified) return null;
    } else if (driveQualified || relPath.startsWith("\\")) {
      // On POSIX a Windows drive path or backslash path is a foreign string,
      // never a file inside this workspace; only genuine leading-"/"
      // absolutes are classified.
      return null;
    }
    abs = resolve(relPath);
  } else {
    // Normalize backslashes before resolving so "..\outside.txt" and
    // "a\..\..\outside.txt" collapse and refuse identically on every platform
    // while "..foo.txt" and "src\..bar.mjs" stay accepted.
    abs = resolve(root, relPath.replace(/\\/g, "/"));
  }
  let rel = relative(root, abs);
  if (allowAbsolute && isEscapingRel(rel)) {
    // Symlinked workspace roots (macOS /var → /private/var): a realpath-
    // spelled candidate escapes lexically but lives inside the real root.
    const realRoot = getCachedRealpathRoot(root);
    if (realRoot && realRoot !== root) rel = relative(realRoot, abs);
  }
  if (isEscapingRel(rel)) return null;

  // Symlink-safe containment: a path that stays inside the root lexically
  // may still escape it through symlinks. Resolve the real path and re-check
  // before any caller touches disk or git through this result, and key the
  // result by the real path so content and blob SHA always describe the same
  // file. Missing paths keep the lexical resolution (the stat layer reports
  // them missing either way).
  let finalAbs = abs;
  try {
    const realRoot = getCachedRealpathRoot(root);
    const realAbs = realpathSync(abs);
    if (realRoot) {
      const realRel = relative(realRoot, realAbs);
      if (isEscapingRel(realRel)) return null;
      rel = realRel;
    }
    finalAbs = realAbs;
  } catch {
    // ENOENT and friends: keep the lexical resolution.
  }
  const normalized = rel.replace(/\\/g, "/");
  if (normalized.startsWith("-")) return null;
  return { rel: normalized, abs: finalAbs };
}

/**
 * Stat a path and return its Stats only when it is a regular file.
 * Directories, symlinks to directories, missing paths and permission failures
 * all yield null, so callers never need their own try/catch.
 */
function statRegularFile(abs) {
  try {
    const stats = statSync(abs);
    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

function isRegularFile(abs) {
  return Boolean(statRegularFile(abs));
}

// ---------------------------------------------------------------------------
// Git status & diff
// ---------------------------------------------------------------------------

const GIT_STATUS_CODE_RE = /^(?:[ MTADRCU][ MTADRCU]|\?\?)$/;

/**
 * Parse `git status --porcelain=v1 -z` output into structured entries.
 *
 * In git porcelain v1 -z output, records are separated by NUL (\0) bytes.
 * Plain change records have the layout:
 *   "XY <path>\0"
 * Rename and copy records have the layout:
 *   "XY <new-path>\0<origin-path>\0"
 * where the new path appears first and the original path chunk is consumed as
 * the origin rather than re-emitted as an entry.
 *
 * Returns an array of { xy, relPath, origPath? } where xy is the two-char
 * status code (e.g. "M ", "??", "AM", "R ", "C "). Empty, misaligned, or
 * truncated records are skipped.
 *
 * @param {string} raw
 * @returns {Array<{ xy: string, relPath: string, origPath?: string }>}
 */
export function parsePorcelain(raw) {
  if (typeof raw !== "string" || !raw) return [];
  // -z uses NUL as separator. Rename/copy entries are "XY new\0orig\0".
  const chunks = raw.split("\0");
  const entries = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (chunk.length < 4 || chunk[2] !== " ") continue;
    const xy = chunk.slice(0, 2);
    if (!GIT_STATUS_CODE_RE.test(xy)) continue;
    const path = chunk.slice(3);
    if (!path) continue;
    if (xy[0] === "R" || xy[0] === "C" || xy[1] === "R" || xy[1] === "C") {
      const orig = chunks[i + 1];
      i += 1;
      if (!orig) continue;
      entries.push({ xy, relPath: path, origPath: orig });
    } else {
      entries.push({ xy, relPath: path });
    }
  }
  // A rename's source can linger on disk as an untracked file; the rename
  // entry already accounts for that path, so do not report it a second time.
  const origins = new Set(entries.filter((e) => e.origPath).map((e) => e.origPath));
  return entries.filter((e) => !(e.xy === "??" && origins.has(e.relPath)));
}

function resolveBranch(workspaceRoot) {
  const branchRes = runGitFull(workspaceRoot, ["branch", "--show-current"]);
  if (branchRes.ok) {
    return branchRes.stdout ? branchRes.stdout : "HEAD";
  }
  const fallbackRes = runGitFull(workspaceRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  return fallbackRes.ok && fallbackRes.stdout ? fallbackRes.stdout : "HEAD";
}

function resolveTracking(workspaceRoot) {
  let ahead = 0;
  let behind = 0;
  const trackingRes = runGitFull(workspaceRoot, [
    "rev-list",
    "--left-right",
    "--count",
    "HEAD...@{upstream}"
  ]);
  if (trackingRes.ok && trackingRes.stdout) {
    const parts = trackingRes.stdout.split("\t");
    ahead = parseInt(parts[0], 10) || 0;
    behind = parseInt(parts[1], 10) || 0;
  }
  return { ahead, behind };
}

/**
 * Get git status for the workspace.
 *
 * Runs `git status --porcelain=v1 -z` and returns structured information:
 * { porcelain: string | null, files: FileEntry[] | null, branch: string, ahead: number, behind: number, errorCode: string | null }
 * Returns null if the target directory is not a git repository or git cannot run.
 * If status output exceeds options.maxBuffer, returns { porcelain: null, files: null, branch, ahead, behind, errorCode: "ENOBUFS" }.
 *
 * @param {string} workspaceRoot
 * @param {{ includeUntracked?: boolean, maxBuffer?: number }} [options]
 * @returns {{ porcelain: string | null, files: Array<{ xy: string, relPath: string, origPath?: string }> | null, branch: string, ahead: number, behind: number, errorCode: string | null } | null}
 */
export function getGitStatus(workspaceRoot, options = {}) {
  const { includeUntracked = true, maxBuffer } = options;
  const statusRes = runGitFull(
    workspaceRoot,
    [
      "status",
      "--porcelain=v1",
      "-z",
      includeUntracked ? "" : "-uno"
    ].filter(Boolean),
    undefined,
    { maxBuffer }
  );

  if (!statusRes.ok) {
    if (statusRes.errorCode === "ENOBUFS") {
      const gitDirRes = runGitFull(workspaceRoot, ["rev-parse", "--git-dir"]);
      if (gitDirRes.ok) {
        const branch = resolveBranch(workspaceRoot);
        const { ahead, behind } = resolveTracking(workspaceRoot);
        return {
          porcelain: null,
          files: null,
          branch,
          ahead,
          behind,
          errorCode: "ENOBUFS"
        };
      }
    }
    return null;
  }

  const branch = resolveBranch(workspaceRoot);
  const { ahead, behind } = resolveTracking(workspaceRoot);

  return {
    porcelain: statusRes.stdout,
    files: parsePorcelain(statusRes.stdout),
    branch,
    ahead,
    behind,
    errorCode: null
  };
}

/**
 * Get `git diff --numstat -z` plus `git diff --raw -z` for changed files
 * (against `options.baseRef`, default "HEAD", or the index when
 * `options.staged` is true).
 *
 * Returns `{ files, raw }`:
 * - `files` holds one entry per changed record. Plain changes are
 *   `{ added, deleted, path }`; renames and copies are one entry
 *   `{ added, deleted, path: <new>, origPath: <old> }`. Binary files
 *   report `{ added: 0, deleted: 0 }`: git emits `-`/`-` for their
 *   counts and `-` maps to 0.
 * - `raw` mirrors the same diff in git's `--raw -z` format:
 *   NUL-delimited records with literal (never octal-quoted) UTF-8
 *   paths; `""` when that call fails.
 *
 * Returns null, with git never spawned when the cause is detectable up
 * front, when: `baseRef` is not a non-empty string, starts with `-`
 * (so option-like values such as `--output=<file>` can never reach git
 * as options), or contains NUL; the workspace is not a git repository;
 * git fails or the ref cannot be resolved; or HEAD is unborn (a fresh
 * repo with no commits has no diff baseline — staged adds remain
 * visible via `getGitStatus`).
 */
/**
 * Parse `git diff --numstat -z` stdout into the structured file list used by
 * `getGitDiff`. `-` line counts (binary files) map to 0.
 *
 * -z numstat: "added\tdeleted\tpath\0" or, for renames/copies,
 * "added\tdeleted\t\0old\0new\0". Report a rename once, as one entry
 * carrying both the new and the original path. Empty, misaligned, or
 * truncated records are skipped.
 *
 * @param {string} raw
 * @returns {Array<{ added: number, deleted: number, path: string, origPath?: string }>}
 */
export function parseNumstatZ(raw) {
  const files = [];
  if (typeof raw !== "string" || raw === "") return files;
  const chunks = raw.split("\0");
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk) continue;
    const parts = chunk.split("\t");
    if (parts.length < 3) continue;
    const added = parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0;
    const deleted = parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0;
    const path = parts.slice(2).join("\t");
    if (path !== "") {
      files.push({ added, deleted, path });
      continue;
    }
    // Rename/copy record: both paths live in the next two chunks. A
    // record missing either one is truncated and skipped.
    const origPath = chunks[i + 1];
    const newPath = chunks[i + 2];
    i += 2;
    if (!origPath || !newPath) continue;
    files.push({ added, deleted, path: newPath, origPath });
  }
  return files;
}

export function getGitDiff(workspaceRoot, options = {}) {
  const { baseRef = "HEAD", staged = false } = options;
  if (typeof baseRef !== "string" || baseRef === "" || baseRef.startsWith("-") || baseRef.includes("\0")) {
    return null;
  }
  const build = (flags) => {
    const args = ["diff", ...flags];
    if (staged) args.push("--staged");
    args.push(baseRef, "--");
    return args;
  };

  const numstat = runGitFull(workspaceRoot, build(["--numstat", "-z"]));
  if (!numstat.ok) return null;
  const files = parseNumstatZ(numstat.stdout);

  const raw = runGitFull(workspaceRoot, build(["--raw", "-z"]));
  return { files, raw: raw.ok ? raw.stdout : "" };
}

// ---------------------------------------------------------------------------
// Unified patch parsing & hunk extraction (Story 14.1)
// ---------------------------------------------------------------------------

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

const DEFAULT_MAX_HUNKS_PER_FILE = 6;
const MAX_HUNKS_PER_FILE_CEILING = 20;
const DEFAULT_MAX_LINES_PER_HUNK = 24;
const MAX_LINES_PER_HUNK_CEILING = 60;

function normalizePatchCap(value, defaultValue, ceiling) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return Math.min(value, ceiling);
  }
  return defaultValue;
}

/** Clamp `--unified=<n>` to the 0..5 range the patch helpers expose. */
function normalizeUnified(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 3;
  return Math.min(5, n);
}

/**
 * Unquote a git C-quoted path. `core.quotepath=off` keeps non-ASCII and
 * spaces literal, but paths containing a quote or control characters are
 * still emitted wrapped in double quotes with backslash escapes.
 */
function unquoteGitPath(value) {
  const p = String(value || "");
  if (p.length >= 2 && p.startsWith('"') && p.endsWith('"')) {
    let out = "";
    for (let i = 1; i < p.length - 1; i++) {
      const ch = p[i];
      if (ch === "\\" && i + 1 < p.length - 1) {
        i += 1;
        const esc = p[i];
        if (esc === "n") out += "\n";
        else if (esc === "t") out += "\t";
        else if (esc === "r") out += "\r";
        else out += esc;
      } else {
        out += ch;
      }
    }
    return out;
  }
  return p;
}

/** Strip the `a/` / `b/` diff-side prefix; `/dev/null` maps to null. */
function stripDiffPathPrefix(value) {
  const p = String(value || "");
  if (!p || p === "/dev/null") return null;
  if (p.startsWith("a/") || p.startsWith("b/")) return p.slice(2);
  return p;
}

/**
 * Parse a `git diff`/`git show --patch` unified patch (raw string, no
 * subprocess) into per-file structures. Pure: never touches disk, git,
 * stdin, stdout, or process state.
 *
 * Handles `new file mode`/`deleted file mode`/`rename|copy from|to` headers
 * (paths stay literal under `core.quotepath=off`), `Binary files`/`GIT binary
 * patch` markers (no hunks), `\ No newline at end of file` markers (metadata,
 * never a diff line), and paths with spaces. Each hunk carries 1-based
 * `oldLine`/`newLine` numbers computed from its `@@` header, and `anchor` —
 * the first added line's new-file position, falling back to the first context
 * line, then the hunk's `newStart` (a raw line number; callers verify it
 * against disk before exposing it as a proof anchor).
 *
 * Options: `maxHunksPerFile` (default 6, ceiling 20) and `maxLinesPerHunk`
 * (default 24, ceiling 60). Dropped hunks set `hunksTruncated` on the file;
 * lines past the cap set `truncated` on the hunk. Unknown header/body lines
 * are skipped without aborting the parse. A non-string or empty patch yields
 * `{ files: [] }`.
 *
 * @param {string} rawPatch
 * @param {{ maxHunksPerFile?: number, maxLinesPerHunk?: number }} [options]
 * @returns {{ files: Array<{ filePath: string|null, origPath: string|null, status: string, isBinary: boolean, hunks: Array<object>, hunksTotal: number, hunksTruncated: boolean }> }}
 */
export function parseUnifiedDiff(rawPatch, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const maxHunksPerFile = normalizePatchCap(opts.maxHunksPerFile, DEFAULT_MAX_HUNKS_PER_FILE, MAX_HUNKS_PER_FILE_CEILING);
  const maxLinesPerHunk = normalizePatchCap(opts.maxLinesPerHunk, DEFAULT_MAX_LINES_PER_HUNK, MAX_LINES_PER_HUNK_CEILING);
  const files = [];
  if (typeof rawPatch !== "string" || rawPatch === "") return { files };

  const lines = rawPatch.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));

  let current = null;
  let pendingOld = null;
  let pendingNew = null;
  let gitOldPath = null;
  let gitNewPath = null;
  let hunk = null;
  let nextOld = 0;
  let nextNew = 0;
  let hunkRemaining = 0;
  let hunksSeen = 0;
  let skipBody = false;

  const finalizeFile = () => {
    if (!current) return;
    if (current.filePath === null) {
      current.filePath = pendingNew || pendingOld || gitNewPath || gitOldPath;
    }
    if (current.origPath === null && pendingOld && pendingOld !== current.filePath) {
      current.origPath = pendingOld;
    }
    if (
      current.origPath === null &&
      gitOldPath &&
      gitOldPath !== current.filePath &&
      (current.status === "renamed" || current.status === "copied")
    ) {
      current.origPath = gitOldPath;
    }
    current.hunksTotal = hunksSeen;
    files.push(current);
  };

  const pushHunkLine = (line) => {
    if (hunk.lines.length >= maxLinesPerHunk) {
      hunk.truncated = true;
      skipBody = true;
      return;
    }
    const marker = line[0];
    if (marker === "+") {
      hunk.lines.push({ type: "add", text: line.slice(1), oldLine: null, newLine: nextNew++ });
    } else if (marker === "-") {
      hunk.lines.push({ type: "del", text: line.slice(1), oldLine: nextOld++, newLine: null });
    } else {
      hunk.lines.push({ type: "context", text: marker === " " ? line.slice(1) : line, oldLine: nextOld++, newLine: nextNew++ });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith("diff --git ")) {
      finalizeFile();
      current = {
        filePath: null,
        origPath: null,
        status: "modified",
        isBinary: false,
        hunks: [],
        hunksTotal: 0,
        hunksTruncated: false
      };
      pendingOld = null;
      pendingNew = null;
      gitOldPath = null;
      gitNewPath = null;
      hunk = null;
      hunkRemaining = 0;
      hunksSeen = 0;
      skipBody = false;
      // `diff --git a/<old> b/<new>`: split on the first " b/" separator so
      // spaces inside quotepath-off paths survive. These are the only path
      // source for binary entries, which carry no ---/+++ header lines.
      const rest = line.slice("diff --git ".length);
      const sep = rest.indexOf(" b/");
      if (sep !== -1) {
        gitOldPath = stripDiffPathPrefix(unquoteGitPath(rest.slice(0, sep)));
        gitNewPath = stripDiffPathPrefix(unquoteGitPath(rest.slice(sep + 3)));
        current.filePath = gitNewPath || gitOldPath;
      }
      continue;
    }

    // "\ No newline at end of file" is metadata, never a diff line; it can
    // appear both inside a hunk body and right after its last counted line.
    if (line.startsWith("\\ ")) continue;

    if (!current) continue;

    if (line.startsWith("@@ ")) {
      const m = line.match(HUNK_HEADER_RE);
      if (!m) {
        skipBody = false;
        continue;
      }
      hunksSeen += 1;
      if (current.filePath === null) {
        current.filePath = pendingNew || pendingOld || gitNewPath || gitOldPath;
      }
      if (current.origPath === null && pendingOld && pendingOld !== current.filePath) {
        current.origPath = pendingOld;
      }
      const oldCount = m[2] === undefined ? 1 : parseInt(m[2], 10);
      const newCount = m[4] === undefined ? 1 : parseInt(m[4], 10);
      hunkRemaining = oldCount + newCount;
      nextOld = parseInt(m[1], 10);
      nextNew = parseInt(m[3], 10);
      if (current.hunks.length >= maxHunksPerFile) {
        current.hunksTruncated = true;
        hunk = null;
        skipBody = true;
        continue;
      }
      skipBody = false;
      hunk = {
        header: line.trim(),
        contextSymbol: (m[5] || "").trim(),
        oldStart: parseInt(m[1], 10),
        oldCount,
        newStart: parseInt(m[3], 10),
        newCount,
        anchor: null,
        lines: [],
        truncated: false
      };
      current.hunks.push(hunk);
      continue;
    }

    if (hunkRemaining > 0) {
      const marker = line[0];
      const isBodyLine = marker === "+" || marker === "-" || marker === " " || line === "";
      if (isBodyLine) {
        hunkRemaining -= 1;
        if (!skipBody && hunk) pushHunkLine(line);
        continue;
      }
      // Not a body line although the header promised more: stop treating the
      // stream as hunk body and let the header branch classify this line.
      hunkRemaining = 0;
    }

    if (line.startsWith("--- ")) {
      pendingOld = stripDiffPathPrefix(unquoteGitPath(line.slice(4)));
      continue;
    }
    if (line.startsWith("+++ ")) {
      pendingNew = stripDiffPathPrefix(unquoteGitPath(line.slice(4)));
      continue;
    }
    if (line.startsWith("rename from ")) {
      current.origPath = unquoteGitPath(line.slice("rename from ".length));
      current.status = "renamed";
      continue;
    }
    if (line.startsWith("rename to ")) {
      current.filePath = unquoteGitPath(line.slice("rename to ".length));
      current.status = "renamed";
      continue;
    }
    if (line.startsWith("copy from ")) {
      current.origPath = unquoteGitPath(line.slice("copy from ".length));
      current.status = "copied";
      continue;
    }
    if (line.startsWith("copy to ")) {
      current.filePath = unquoteGitPath(line.slice("copy to ".length));
      current.status = "copied";
      continue;
    }
    if (line.startsWith("new file mode")) {
      current.status = "added";
      continue;
    }
    if (line.startsWith("deleted file mode")) {
      current.status = "deleted";
      continue;
    }
    if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch")) {
      current.isBinary = true;
      continue;
    }
    // old mode / new mode / similarity index / dissimilarity index / index
    // lines carry no path or hunk data this parser needs: skipped.
  }
  finalizeFile();

  for (const file of files) {
    for (const h of file.hunks) {
      const firstAdd = h.lines.find((l) => l.type === "add");
      const firstCtx = h.lines.find((l) => l.type === "context");
      // Del-only hunks on a deleted file have newStart 0: no new-file line
      // exists, so the anchor is null rather than an invalid line 0.
      h.anchor = firstAdd ? firstAdd.newLine : firstCtx ? firstCtx.newLine : h.newStart >= 1 ? h.newStart : null;
    }
  }
  return { files };
}

/**
 * Fetch the unified patch for a workspace change and return parsed per-file
 * hunks with numstat counts. Read-only and shell-free: git runs through
 * `runGitFull` argument vectors scoped to `workspaceRoot` with
 * `-c core.quotepath=off` (literal UTF-8 paths), `--no-color`,
 * `--no-ext-diff`, `-M` (rename detection), and `--unified=<0..5>` (default 3).
 *
 * Modes:
 * - `"working-tree"` (default): `git diff [--staged] <baseRef> --` — tracked
 *   changes against `baseRef` (default "HEAD"); untracked files never appear
 *   (callers synthesize their hunks from disk).
 * - `"commit"`: `git show --format= --patch --root <commitRef>` plus
 *   `--numstat -z --root` so the initial commit still yields its full patch.
 *
 * Option-injection guard: a `baseRef`/`commitRef` that is empty, not a
 * string, starts with `-` (so option-like values such as `--output=<file>`
 * can never reach git), or contains NUL returns null before any spawn and
 * creates no file. `maxHunksPerFile` (default 6, ceiling 20) and
 * `maxLinesPerHunk` (default 24, ceiling 60) pass through to
 * `parseUnifiedDiff`; each hunk's `anchor` is the raw new-file line number —
 * callers must verify it against disk before exposing it as a proof anchor.
 *
 * Returns null when git fails (non-repository, unborn HEAD, unresolvable
 * ref) or the patch call errors.
 *
 * @param {string} workspaceRoot
 * @param {{ mode?: "working-tree"|"commit", baseRef?: string, commitRef?: string, staged?: boolean, unified?: number, maxHunksPerFile?: number, maxLinesPerHunk?: number }} [options]
 * @returns {{ mode: "working-tree"|"commit", files: Array<{ filePath: string|null, origPath: string|null, status: string, isBinary: boolean, added: number, deleted: number, hunks: Array<object>, hunksTotal: number, hunksTruncated: boolean }> }|null}
 */
export function getGitPatchHunks(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const mode = opts.mode === "commit" ? "commit" : "working-tree";
  const { baseRef = "HEAD", commitRef, staged = false } = opts;
  if (mode === "commit") {
    if (
      typeof commitRef !== "string" ||
      commitRef === "" ||
      commitRef.startsWith("-") ||
      commitRef.includes("\0")
    ) {
      return null;
    }
  } else if (
    typeof baseRef !== "string" ||
    baseRef === "" ||
    baseRef.startsWith("-") ||
    baseRef.includes("\0")
  ) {
    return null;
  }

  const unified = normalizeUnified(opts.unified);
  const patchOptions = {
    maxHunksPerFile: opts.maxHunksPerFile,
    maxLinesPerHunk: opts.maxLinesPerHunk
  };
  const shared = ["-c", "core.quotepath=off"];
  let patchArgs;
  let numstatArgs;
  if (mode === "commit") {
    patchArgs = [
      ...shared,
      "show",
      "--format=",
      "--patch",
      "--no-color",
      "--no-ext-diff",
      "-M",
      `--unified=${unified}`,
      "--root",
      commitRef
    ];
    numstatArgs = [...shared, "show", "--format=", "--numstat", "-z", "--root", commitRef];
  } else {
    patchArgs = [...shared, "diff", "--no-color", "--no-ext-diff", "-M", `--unified=${unified}`];
    numstatArgs = [...shared, "diff", "--numstat", "-z", "-M"];
    if (staged) {
      patchArgs.push("--staged");
      numstatArgs.push("--staged");
    }
    patchArgs.push(baseRef, "--");
    numstatArgs.push(baseRef, "--");
  }

  const patchRes = runGitFull(workspaceRoot, patchArgs);
  if (!patchRes.ok) return null;
  const parsed = parseUnifiedDiff(patchRes.stdout, patchOptions);

  const numstatRes = runGitFull(workspaceRoot, numstatArgs);
  if (!numstatRes.ok) return null;
  const byPath = new Map();
  for (const entry of parseNumstatZ(numstatRes.stdout)) {
    byPath.set(entry.path, entry);
  }

  const files = parsed.files.map((file) => {
    const stat = file.filePath !== null ? byPath.get(file.filePath) : undefined;
    return { ...file, added: stat ? stat.added : 0, deleted: stat ? stat.deleted : 0 };
  });
  return { mode, files };
}

// ---------------------------------------------------------------------------
// Blob SHA & file reading
// ---------------------------------------------------------------------------

/**
 * Get the git blob SHA for a relative file path.
 * Uses `git hash-object` so it works even for untracked files.
 * Returns the 40-char hex SHA or null.
 */
export function getFileBlobSha(workspaceRoot, relPath) {
  const target = resolveWorkspacePath(workspaceRoot, relPath);
  if (!target || !isRegularFile(target.abs)) return null;
  const sha = runGit(workspaceRoot, ["hash-object", "--", target.rel]);
  return sha || null;
}

/** Largest file readLiveFile will decode unless a caller lowers the cap. */
const DEFAULT_MAX_FILE_BYTES = 1024 * 1024;

function normalizeMaxBytes(value) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return Math.min(value, DEFAULT_MAX_FILE_BYTES);
  }
  return DEFAULT_MAX_FILE_BYTES;
}

const MAX_SCAN_DEPTH = 4;
const DEFAULT_MAX_FILES = 5000;
const DEFAULT_MAX_DIRS = 1000;
const DEFAULT_MAX_ENTRIES_PER_DIR = 2000;

function normalizeCap(value, ceiling) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return Math.min(value, ceiling);
  }
  return ceiling;
}

const SCAN_IMPORT_MAX_FILES_DEFAULT = 200;
const SCAN_IMPORT_MAX_FILES = 2000;

const DEFAULT_MAX_COMMITS = 20;
const MAX_COMMITS = 500;

function normalizeMaxCommits(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n === 0) {
    return DEFAULT_MAX_COMMITS;
  }
  return Math.min(MAX_COMMITS, Math.max(1, n));
}

/**
 * Read a file from disk and return its content + git blob SHA.
 *
 * Returns the stable 3-key shape { content: string | null, blobSha: string | null, exists: boolean }:
 * - Missing, escaped/refused, invalid-root, directory, broken-symlink, or
 *   unreadable (EACCES/EPERM) inputs yield
 *   { content: null, blobSha: null, exists: false } without throwing.
 * - Existing regular files that are binary (contain a 0x00 byte) or larger
 *   than `options.maxBytes` yield { content: null, blobSha, exists: true }
 *   without ever being decoded as UTF-8.
 *
 * @param {string} workspaceRoot
 * @param {string} relPath
 * @param {{ maxBytes?: number, includeSha?: boolean }} [options]
 *   `maxBytes` may lower, never raise, the 1 MiB default cap. `includeSha:
 *   false` skips the single `git hash-object` spawn for callers that only need
 *   content (symbol and import scans).
 */
export function readLiveFile(workspaceRoot, relPath, options = {}) {
  const missing = { content: null, blobSha: null, exists: false };
  const target = resolveWorkspacePath(workspaceRoot, relPath);
  if (!target) return missing;
  const stats = statRegularFile(target.abs);
  if (!stats) return missing;

  const opts = options && typeof options === "object" ? options : {};
  const includeSha = opts.includeSha !== false;
  const maxBytes = normalizeMaxBytes(opts.maxBytes);
  const readSha = () =>
    includeSha ? runGit(workspaceRoot, ["hash-object", "--", target.rel]) || null : null;

  // Check the stat size before reading so oversized files are never slurped.
  if (stats.size > maxBytes) {
    return { content: null, blobSha: readSha(), exists: true };
  }

  let buf;
  try {
    buf = readFileSync(target.abs);
  } catch {
    return missing;
  }

  // NUL bytes anywhere mean binary; a file that grew past the cap between
  // statSync and readFileSync is treated the same way. Neither is decoded.
  const content = buf.length > maxBytes || buf.includes(0) ? null : buf.toString("utf8");
  return { content, blobSha: readSha(), exists: true };
}

/**
 * Batch-read working-tree blob SHAs using exactly one
 * `git hash-object --stdin-paths` spawn. Semantics are identical to
 * `getFileBlobSha` — both run `git hash-object` on the path, so
 * .gitattributes / core.autocrlf clean filters apply the same way, and
 * untracked or unstaged-edited files are covered (no index involved; the
 * command also works outside any git repository).
 *
 * Returns `Map<relPath, blobSha>` keyed by the `resolveWorkspacePath`-
 * normalized forward-slash relative path. Input paths are omitted (never
 * invented) when refused by containment, when the normalized name contains a
 * newline (unrepresentable in the line-oriented `--stdin-paths` protocol), or
 * when not a regular file on disk; duplicate spellings collapse to one
 * first-wins key.
 *
 * Output is matched positionally — git emits one SHA line per input path in
 * input order — so keys come from our own input list and can never be
 * truncated by spaces or quoting. A SHAs-per-paths count mismatch or any
 * non-zero git exit discards the partial output and yields an empty map
 * (fail-safe: freshness callers then report every key changed; per-path
 * tolerance is deliberately deferred). Input size is bounded only by the
 * caller's array (~2000 paths ≈ 200 ms, one spawn; runGitFull's 8000 ms
 * timeout bounds a pathological batch).
 *
 * @param {string} workspaceRoot
 * @param {string[]} relPaths
 * @returns {Map<string, string>}
 */
/**
 * Run git hash-object --stdin-paths on the normalized, regular-file subset of
 * relPaths and return { shas: Map<rel, sha>, ok: boolean, errorCode: string|null, stderr: string }.
 */
function hashPathsFull(workspaceRoot, relPaths) {
  const map = new Map();
  if (!Array.isArray(relPaths) || relPaths.length === 0) {
    return { shas: map, ok: true, errorCode: null, stderr: "" };
  }
  const rels = [];
  const seen = new Set();
  for (const relPath of relPaths) {
    const target = resolveWorkspacePath(workspaceRoot, relPath);
    if (!target || target.rel.includes("\n") || !isRegularFile(target.abs)) continue;
    if (!seen.has(target.rel)) {
      seen.add(target.rel);
      rels.push(target.rel);
    }
  }
  if (rels.length === 0) {
    return { shas: map, ok: true, errorCode: null, stderr: "" };
  }
  const result = runGitFull(workspaceRoot, ["hash-object", "--stdin-paths"], rels.join("\n") + "\n");
  if (!result.ok) {
    return { shas: map, ok: false, errorCode: result.errorCode, stderr: result.stderr };
  }
  const shas = result.stdout.split("\n").map((l) => l.trim());
  if (shas.length !== rels.length) {
    return { shas: map, ok: false, errorCode: "COUNT_MISMATCH", stderr: result.stderr || "hash count mismatch" };
  }
  rels.forEach((rel, i) => {
    if (shas[i]) map.set(rel, shas[i]);
  });
  return { shas: map, ok: true, errorCode: null, stderr: "" };
}

export function batchGetBlobShas(workspaceRoot, relPaths) {
  return hashPathsFull(workspaceRoot, relPaths).shas;
}

// ---------------------------------------------------------------------------
// Freshness lock
// ---------------------------------------------------------------------------

/**
 * Compute an order-stable freshness lock over git HEAD plus a snapshot map of
 * { relPath: working-treeBlobSha } (Story 9.1, FR-9).
 *
 * The digest folds `git rev-parse HEAD` (or `options.headSha` when supplied)
 * together with NUL-delimited, `resolveWorkspacePath`-normalized
 * `[relPath, blobSha]` pairs sorted by key then SHA, so:
 * - any out-of-band working-tree edit changes a SHA and flips the digest;
 * - any commit/checkout/rebase moving HEAD flips the digest even when the
 *   watched SHAs are unchanged;
 * - key insertion order and equivalent spellings ("./a.js", "src\\a.js")
 *   never change the digest.
 *
 * Outside a git repository (or with an unborn HEAD) the head component
 * degrades to the literal "no-head". A null/empty/non-plain-object snapshot
 * returns the sentinel "empty" with zero git spawns. Values are hashed as
 * strings; non-string SHA values hash as "" (fail-safe: distinct maps still
 * compare distinct only insofar as their keys differ — callers must pass
 * `Record<relPath, string>` per the freshness contract).
 *
 * @param {string} workspaceRoot
 * @param {Record<string, string>|null|undefined} fileShas
 * @param {{ headSha?: string|null }} [options]
 *   `headSha` pre-resolves the HEAD component (0 git spawns when provided).
 * @returns {string} "empty" or an 8-char lowercase hex digest.
 */
export function computeFreshnessLock(workspaceRoot, fileShas, options = {}) {
  if (!fileShas || typeof fileShas !== "object" || Array.isArray(fileShas) || Object.keys(fileShas).length === 0) {
    return "empty";
  }
  let head = "no-head";
  if (options && typeof options === "object" && "headSha" in options) {
    head = typeof options.headSha === "string" && options.headSha !== "" ? options.headSha : "no-head";
  } else if (typeof workspaceRoot === "string" && workspaceRoot !== "") {
    const resolved = runGit(workspaceRoot, ["rev-parse", "HEAD"]);
    head = typeof resolved === "string" && resolved !== "" ? resolved : "no-head";
  }
  const pairs = Object.entries(fileShas).map(([rawKey, rawVal]) => {
    const target = resolveWorkspacePath(workspaceRoot, rawKey);
    const key = target ? target.rel : String(rawKey);
    const sha = typeof rawVal === "string" ? rawVal : "";
    return [key, sha];
  });
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const payload = `head\0${head}\0${pairs.map(([k, v]) => `${k}\0${v}`).join("\0")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Detect which files have changed since a previous freshness snapshot.
 *
 * `sinceBlobShas` is a `Record<relPath, blobSha>` of 40-char hex string SHAs as
 * previously captured via `getFileBlobSha`/`batchGetBlobShas` (a caller passing
 * non-string values classifies as changed, never fresh). Keys are normalized
 * through `resolveWorkspacePath` for lookup, but `changed`/`unchanged` report
 * each caller's original key spelling.
 *
 * Every fail-safe direction classifies as `changed`: refused (escaping or
 * invalid) keys, files missing from the batch map (deleted, embedded-newline
 * names, unreadable) and mismatched SHAs. `stale` is `changed.length > 0`. An
 * empty or null snapshot short-circuits with zero git spawns; any other call
 * runs exactly one `batchGetBlobShas` spawn unless `options.currentShas` is supplied.
 *
 * Returns { changed: string[], unchanged: string[], stale: boolean }.
 */
export function detectFileChanges(workspaceRoot, sinceBlobShas, options = {}) {
  if (!sinceBlobShas || Object.keys(sinceBlobShas).length === 0) {
    return { changed: [], unchanged: [], stale: false };
  }
  const currentShas =
    options?.currentShas instanceof Map
      ? options.currentShas
      : batchGetBlobShas(workspaceRoot, Object.keys(sinceBlobShas));
  const changed = [];
  const unchanged = [];
  for (const [relPath, prevSha] of Object.entries(sinceBlobShas)) {
    // Normalize through the same containment helper as the batch lookup so
    // "./a.txt" and "src\\a.js" keys match their forward-slash map entries;
    // refused (escaping/invalid) keys can never match and count as changed.
    const target = resolveWorkspacePath(workspaceRoot, relPath);
    const curSha = target ? currentShas.get(target.rel) : undefined;
    if (!curSha || curSha !== prevSha) {
      changed.push(relPath);
    } else {
      unchanged.push(relPath);
    }
  }
  return { changed, unchanged, stale: changed.length > 0 };
}

/**
 * Capture a git-hash freshness lock over git HEAD and the working-tree blob SHAs
 * of the supplied relative paths (Story 9.2, FR-9).
 *
 * Normalizes and dedupes paths through resolveWorkspacePath, keeps only regular
 * files, hashes them in one spawn, resolves HEAD in one spawn, and returns
 * { lock, headSha, files, lockedAt }.
 *
 * With no hashable paths, returns { lock: "empty", headSha: null, files: {}, lockedAt }
 * with zero git spawns. When hashing fails (e.g. git unavailable), returns null.
 *
 * @param {string} workspaceRoot
 * @param {string[]} relPaths
 * @returns {{ lock: string, headSha: string|null, files: Record<string, string>, lockedAt: string }|null}
 */
export function captureFreshnessLock(workspaceRoot, relPaths) {
  const lockedAt = new Date().toISOString();
  if (!Array.isArray(relPaths) || relPaths.length === 0) {
    return { lock: "empty", headSha: null, files: {}, lockedAt };
  }
  const rels = [];
  const seen = new Set();
  for (const relPath of relPaths) {
    const target = resolveWorkspacePath(workspaceRoot, relPath);
    if (!target || target.rel.includes("\n") || !isRegularFile(target.abs)) continue;
    if (!seen.has(target.rel)) {
      seen.add(target.rel);
      rels.push(target.rel);
    }
  }
  if (rels.length === 0) {
    return { lock: "empty", headSha: null, files: {}, lockedAt };
  }
  const hashRes = hashPathsFull(workspaceRoot, rels);
  if (!hashRes.ok) {
    return null;
  }
  const headRes = runGitFull(workspaceRoot, ["rev-parse", "HEAD"]);
  if (headRes.errorCode) {
    return null;
  }
  const headSha = headRes.ok && headRes.stdout ? headRes.stdout.trim() : null;
  // Null prototype: a file literally named "__proto__" must land in the map,
  // not vanish into a prototype setter.
  const files = Object.create(null);
  for (const rel of rels) {
    const sha = hashRes.shas.get(rel);
    if (typeof sha === "string" && sha !== "") {
      files[rel] = sha;
    }
  }
  const lock = computeFreshnessLock(workspaceRoot, files, { headSha });
  return { lock, headSha, files, lockedAt };
}

/**
 * Re-assess a batch of carried freshness locks against the working tree and HEAD
 * in at most two git spawns (Story 9.2, FR-9).
 *
 * @param {string} workspaceRoot
 * @param {Array<object>} locks
 * @param {{ checkedAt?: string }} [options]
 * @returns {{ results: Array<object>, headSha: string|null }} `headSha` rides
 *   beside the results instead of on them — a property attached to the array
 *   itself is silently dropped by JSON.stringify, spread, and structuredClone.
 */
export function assessFreshnessLocks(workspaceRoot, locks, options = {}) {
  if (!Array.isArray(locks)) return { results: [], headSha: null };
  const checkedAt =
    options && typeof options.checkedAt === "string" && options.checkedAt
      ? options.checkedAt
      : new Date().toISOString();

  const allPathsSet = new Set();
  for (const lock of locks) {
    if (lock && typeof lock === "object" && lock.files && typeof lock.files === "object") {
      for (const p of Object.keys(lock.files)) {
        allPathsSet.add(p);
      }
    }
  }

  if (allPathsSet.size === 0) {
    const results = locks.map((lock) => ({
      lock: lock?.lock ?? "empty",
      headSha: lock?.headSha ?? null,
      files: lock?.files ? { ...lock.files } : {},
      lockedAt: lock?.lockedAt ?? null,
      status: "live",
      stale: false,
      currentLock: "empty",
      currentHeadSha: null,
      headChanged: false,
      changed: [],
      unchanged: [],
      checkedAt
    }));
    return { results, headSha: null };
  }

  const allPaths = Array.from(allPathsSet);
  const hashRes = hashPathsFull(workspaceRoot, allPaths);
  const headRes = runGitFull(workspaceRoot, ["rev-parse", "HEAD"]);

  const isDegraded = Boolean(hashRes.errorCode || headRes.errorCode || !hashRes.ok);
  if (isDegraded) {
    const reason = hashRes.errorCode || headRes.errorCode ? "git-unavailable" : "git-failed";
    const detail = reason === "git-failed" ? (hashRes.stderr || "hash-object failed").slice(0, 200) : undefined;
    const results = locks.map((lock) => ({
      lock: lock?.lock ?? null,
      headSha: lock?.headSha ?? null,
      files: lock?.files ? { ...lock.files } : {},
      lockedAt: lock?.lockedAt ?? null,
      status: "degraded",
      stale: true,
      currentLock: null,
      currentHeadSha: null,
      headChanged: false,
      changed: [],
      unchanged: [],
      checkedAt,
      reason,
      ...(detail !== undefined ? { detail } : {})
    }));
    return { results, headSha: null };
  }

  const currentShas = hashRes.shas;
  const currentHeadSha = headRes.ok && headRes.stdout ? headRes.stdout.trim() : null;

  const results = locks.map((lock) => {
    const hasFiles = lock?.files && typeof lock.files === "object" && Object.keys(lock.files).length > 0;
    if (!hasFiles) {
      return {
        lock: lock?.lock ?? "empty",
        headSha: lock?.headSha ?? null,
        files: lock?.files ? { ...lock.files } : {},
        lockedAt: lock?.lockedAt ?? null,
        status: "live",
        stale: false,
        currentLock: "empty",
        currentHeadSha,
        headChanged: false,
        changed: [],
        unchanged: [],
        checkedAt
      };
    }

    const currentSnapshot = Object.create(null);
    for (const relPath of Object.keys(lock.files)) {
      const target = resolveWorkspacePath(workspaceRoot, relPath);
      const curSha = target ? currentShas.get(target.rel) || "" : "";
      currentSnapshot[relPath] = curSha;
    }
    const currentLock = computeFreshnessLock(workspaceRoot, currentSnapshot, { headSha: currentHeadSha });
    const fileChanges = detectFileChanges(workspaceRoot, lock.files, { currentShas });
    const headChanged = Boolean(lock.headSha && currentHeadSha && lock.headSha !== currentHeadSha);
    const isLive = currentLock === lock.lock && !headChanged && fileChanges.changed.length === 0;
    const status = isLive ? "live" : "stale";
    const stale = !isLive;

    return {
      lock: lock?.lock ?? null,
      headSha: lock?.headSha ?? null,
      files: { ...lock.files },
      lockedAt: lock?.lockedAt ?? null,
      status,
      stale,
      currentLock,
      currentHeadSha,
      headChanged,
      changed: fileChanges.changed,
      unchanged: fileChanges.unchanged,
      checkedAt
    };
  });
  return { results, headSha: currentHeadSha };
}

// ---------------------------------------------------------------------------
// Change timeline (git log)
// ---------------------------------------------------------------------------

/**
 * Build a change timeline from recent git log.
 *
 * Runs git log with an argument vector and parses commits newest-first.
 * Merge and empty commits carry `files: []`.
 *
 * Options:
 * - `maxCommits`: default 20, ceiling 500. Non-finite values or 0 default to 20.
 * - `sinceDays`: default 30. A finite number > 0 adds `--since=<n> days ago` as
 *   one argument-vector element; 0 or negative omits the filter.
 *
 * Returns:
 * - `commits`: CommitEntry[] with { hash, author, email, date, subject, files }
 * - `fileTimeline`: FileTimelineEntry[] with { relPath, lastTouched, commitCount, authors }
 *
 * A non-repository, unborn HEAD, or failed git execution returns empty collections
 * { commits: [], fileTimeline: [] } without throwing.
 *
 * @param {string} workspaceRoot
 * @param {{ maxCommits?: number, sinceDays?: number }} [options]
 * @returns {{ commits: CommitEntry[], fileTimeline: FileTimelineEntry[] }}
 */
export function buildChangeTimeline(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const { sinceDays = 30 } = opts;
  const days = Number(sinceDays);
  const count = normalizeMaxCommits(opts.maxCommits);
  const args = [
    "-c",
    "core.quotepath=off",
    "log",
    `-${count}`,
    "--format=%x01%H%x00%an%x00%ae%x00%aI%x00%s",
    "--name-only"
  ];
  if (Number.isFinite(days) && days > 0) args.push(`--since=${Math.floor(days)} days ago`);
  const logOut = runGit(workspaceRoot, args);

  if (!logOut) return { commits: [], fileTimeline: [] };

  const commits = [];
  const fileTimeline = new Map(); // relPath -> { lastTouched, commitCount, authors }

  const blocks = logOut.split("\x01").filter((b) => b.trim());
  for (const block of blocks) {
    const lines = block.split("\n");
    const header = lines[0];
    const headerParts = header.split("\0");
    if (headerParts.length < 5) continue;

    const commit = {
      hash: headerParts[0],
      author: headerParts[1],
      email: headerParts[2],
      date: headerParts[3],
      subject: headerParts[4],
      files: lines.slice(1).filter((l) => l.trim())
    };
    commits.push(commit);

    for (const f of commit.files) {
      const existing = fileTimeline.get(f);
      if (existing) {
        existing.commitCount++;
        if (!existing.authors.has(commit.author)) {
          existing.authors.add(commit.author);
        }
        if (Date.parse(commit.date) > Date.parse(existing.lastTouched)) {
          existing.lastTouched = commit.date;
        }
      } else {
        fileTimeline.set(f, {
          relPath: f,
          lastTouched: commit.date,
          commitCount: 1,
          authors: new Set([commit.author])
        });
      }
    }
  }

  return {
    commits,
    fileTimeline: [...fileTimeline.values()].map((e) => ({
      ...e,
      authors: [...e.authors]
    }))
  };
}

// ---------------------------------------------------------------------------
// Repo structure
// ---------------------------------------------------------------------------

/**
 * Derive a high-level repo structure map from the filesystem.
 *
 * Traverses directories at depth 0 through 4 (rootDir is 0). Directories at
 * depth 5 are listed in `dirs` but not scanned; entries deeper than depth 5
 * are never listed.
 *
 * Symbolic links, directory symlinks, and junctions are never followed and
 * never listed.
 *
 * Directory and file names are skipped if they match common ignore names
 * (.git, node_modules, dist, etc.) or ignore patterns (/^\./, minified/bundles).
 * Dot-directories are skipped consistently with dot-files.
 *
 * Each directory's entries are read in full and sorted before per-entry
 * inspection.
 *
 * Caps can be lowered via options, never raised above defaults:
 * - `maxFiles`: default 5000, ceiling 5000
 * - `maxDirs`: default 1000, ceiling 1000
 * - `maxEntriesPerDir`: default 2000, ceiling 2000
 *
 * `truncated` is true only when an entry was dropped due to reaching a cap
 * (maxFiles, maxDirs, or maxEntriesPerDir), never because of the depth rule.
 *
 * An invalid, missing, or non-directory root returns empty collections without
 * reading process.cwd() or throwing.
 *
 * @param {string} workspaceRoot
 * @param {{ maxFiles?: number, maxDirs?: number, maxEntriesPerDir?: number }} [options]
 * @returns {{ rootDir: string | null, dirs: string[], files: FileInfo[], truncated: boolean }}
 */
export function deriveRepoStructure(workspaceRoot, options = {}) {
  if (typeof workspaceRoot !== "string" || workspaceRoot.length === 0) {
    return { rootDir: null, dirs: [], files: [], truncated: false };
  }

  const root = resolve(workspaceRoot);
  const opts = options && typeof options === "object" ? options : {};
  const maxFiles = normalizeCap(opts.maxFiles, DEFAULT_MAX_FILES);
  const maxDirs = normalizeCap(opts.maxDirs, DEFAULT_MAX_DIRS);
  const maxEntriesPerDir = normalizeCap(opts.maxEntriesPerDir, DEFAULT_MAX_ENTRIES_PER_DIR);

  const skipDirs = new Set([
    ".git", "node_modules", ".zcode", "__pycache__", ".venv",
    "dist", "build", ".next", ".cache", "coverage", ".nyc_output"
  ]);
  const skipPatterns = [/^\./, /\.min\.(js|css)$/, /\.bundle\./];

  function isSkipped(name) {
    return skipDirs.has(name) || skipPatterns.some((p) => p.test(name));
  }

  const dirs = new Set();
  const files = [];
  let truncated = false;

  function walk(dir, depth) {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    entries.sort();

    const candidates = entries.filter((name) => !isSkipped(name));
    let inspectCount = candidates.length;
    if (inspectCount > maxEntriesPerDir) {
      truncated = true;
      inspectCount = maxEntriesPerDir;
    }

    for (let i = 0; i < inspectCount; i++) {
      const name = candidates[i];
      const abs = join(dir, name);
      let s;
      try {
        s = lstatSync(abs);
      } catch {
        continue;
      }
      if (s.isSymbolicLink()) continue;

      if (s.isDirectory()) {
        if (dirs.size >= maxDirs) {
          truncated = true;
          continue;
        }
        const relDir = relative(root, abs).replace(/\\/g, "/");
        dirs.add(relDir);
        if (depth < MAX_SCAN_DEPTH) {
          walk(abs, depth + 1);
        }
      } else if (s.isFile()) {
        if (files.length >= maxFiles) {
          truncated = true;
          continue;
        }
        const relPath = relative(root, abs).replace(/\\/g, "/");
        files.push({
          relPath,
          name: basename(relPath),
          ext: extname(relPath).toLowerCase(),
          dir: dirname(relPath).replace(/\\/g, "/"),
          size: s.size
        });
      }
    }
  }

  walk(root, 0);

  files.sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));

  return { rootDir: root, dirs: [...dirs].sort(), files, truncated };
}

// ---------------------------------------------------------------------------
// Symbol extraction (lightweight regex-based, zero parser deps)
// ---------------------------------------------------------------------------

/**
 * Extract exported symbols, imports, and function/class declarations from
 * a source file. Uses regex-based heuristics — not a full parser.
 * Language is auto-detected from the file extension.
 *
 * Never throws: invalid roots/paths, unreadable, binary, oversized and
 * directory inputs all return the empty shape.
 *
 * Returns { exports: string[], imports: ImportRef[], functions: string[], classes: string[] }.
 */
export function extractFileSymbols(workspaceRoot, relPath, options = {}) {
  const empty = () => ({ exports: [], imports: [], functions: [], classes: [] });
  try {
    const target = resolveWorkspacePath(workspaceRoot, relPath);
    if (!target) return empty();
    // Symbols never need the blob SHA: skip the git spawn for every file.
    const content = readLiveFile(workspaceRoot, target.rel, { includeSha: false }).content;
    if (!content) return empty();
    let m;

    const ext = extname(target.rel).toLowerCase();
    const lang = detectLanguage(ext);

    const exports = [];
    const imports = [];
    const functions = [];
    const classes = [];

    switch (lang) {
      case "javascript":
      case "typescript":
      case "jsx":
      case "tsx": {
        // Named exports: export const/function/class/let/var/async function NAME
        const expRe = /export\s+(?:const|let|var|function|class|async\s+function|default\s+function|default\s+class)\s+(\w+)/g;
        while ((m = expRe.exec(content)) !== null) {
          exports.push(m[1]);
        }
        // export { ... } and export default
        const namedBlockRe = /export\s*\{\s*([^}]+)\}/g;
        while ((m = namedBlockRe.exec(content)) !== null) {
          for (const name of m[1].split(",")) {
            const cleaned = name.trim().replace(/as\s+\w+/, "").trim();
            if (cleaned) exports.push(cleaned);
          }
        }
        // Imports (anchored and comma-delimited to avoid ReDoS backtracking on prose comments)
        const importRe = /(?:^|[;\n])\s*import\s+(?:(?:type\s+)?(?:\{[^}]*\}|\*\s+as\s+\w+|[\w$]+)(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+\w+|[\w$]+))*\s+from\s+)?['"]([^'"]+)['"]/g;
        while ((m = importRe.exec(content)) !== null) {
          imports.push({ specifier: m[1], source: target.rel });
        }
        // Functions
        const funcRe = /(?:export\s+)?(?:async\s+)?function\s+(\w+)/g;
        while ((m = funcRe.exec(content)) !== null) {
          functions.push(m[1]);
        }
        // Classes
        const classRe = /(?:export\s+)?class\s+(\w+)/g;
        while ((m = classRe.exec(content)) !== null) {
          classes.push(m[1]);
        }
        break;
      }
      case "python": {
        const defRe = /^def\s+(\w+)/gm;
        while ((m = defRe.exec(content)) !== null) {
          functions.push(m[1]);
          // In Python, functions with leading underscore are conventionally private,
          // but we still list them as symbols.
        }
        const classRe = /^class\s+(\w+)/gm;
        while ((m = classRe.exec(content)) !== null) {
          classes.push(m[1]);
        }
        const importRe = /^(?:from\s+(\S+)\s+import\s+[\w*,()\s]+|import\s+(\S+))/gm;
        while ((m = importRe.exec(content)) !== null) {
          imports.push({ specifier: m[1] || m[2], source: target.rel });
        }
        break;
      }
      case "go": {
        const funcRe = /^func\s+(?:\([^)]+\)\s+)?(\w+)/gm;
        while ((m = funcRe.exec(content)) !== null) {
          functions.push(m[1]);
        }
        break;
      }
      default:
        break;
    }

    return { exports, imports, functions, classes };
  } catch {
    return empty();
  }
}

function detectLanguage(ext) {
  const map = {
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".jsx": "jsx",
    ".ts": "typescript",
    ".mts": "typescript",
    ".tsx": "tsx",
    ".py": "python",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".rb": "ruby",
    ".php": "php"
  };
  return map[ext] || "unknown";
}

// ---------------------------------------------------------------------------
// Project type classification
// ---------------------------------------------------------------------------

/**
 * Classify the project type from key config files.
 * Returns { language, framework, buildTool, packageManager }.
 */
export function classifyProjectType(workspaceRoot) {
  const root = resolve(workspaceRoot);
  const has = (name) => existsSync(join(root, name));

  let language = "unknown";
  let framework = "none";
  let buildTool = "none";
  let packageManager = "none";

  if (has("package.json")) {
    language = "javascript";
    let pkgJson;
    try { pkgJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")); } catch { pkgJson = {}; }
    const deps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
    if (deps.next || deps.react) framework = deps.next ? "next" : "react";
    else if (deps.vue) framework = "vue";
    else if (deps["@angular/core"]) framework = "angular";
    else if (deps.express) framework = "express";

    if (has("vite.config.js") || has("vite.config.ts")) buildTool = "vite";
    else if (has("webpack.config.js")) buildTool = "webpack";
    else if (deps.typescript || has("tsconfig.json")) buildTool = "tsc";

    if (has("pnpm-lock.yaml")) packageManager = "pnpm";
    else if (has("yarn.lock")) packageManager = "yarn";
    else if (has("package-lock.json")) packageManager = "npm";
    else packageManager = "npm";
  }

  if (has("requirements.txt") || has("pyproject.toml") || has("setup.py")) {
    language = language === "unknown" ? "python" : `${language}+python`;
  }

  if (has("go.mod")) {
    language = language === "unknown" ? "go" : `${language}+go`;
  }

  if (has("Cargo.toml")) {
    language = language === "unknown" ? "rust" : `${language}+rust`;
  }

  return { language, framework, buildTool, packageManager };
}

// ---------------------------------------------------------------------------
// Import graph scanning
// ---------------------------------------------------------------------------

/**
 * Build a directed import adjacency graph for a set of files.
 * Scans import/require/from statements and resolves specifiers.
 *
 * Never throws: an invalid workspace root, invalid options or file list, and
 * unreadable, binary, oversized or directory entries return empty maps or are
 * skipped per file without aborting the scan.
 *
 * Returns { adjacency: Map<srcPath, Set<targetPath>>, reverseEdges: Map<targetPath, Set<srcPath>> }.
 */
export function scanImportGraph(workspaceRoot, options = {}) {
  const adjacency = new Map();
  const reverseEdges = new Map();
  const empty = () => ({ adjacency: new Map(), reverseEdges: new Map() });

  if (typeof workspaceRoot !== "string" || workspaceRoot === "") return empty();
  const opts = options && typeof options === "object" ? options : {};
  const filePaths = opts.filePaths ?? null;
  if (filePaths !== null && !Array.isArray(filePaths)) return empty();
  // Hard ceiling like every other bound in this module: callers may lower via
  // maxFiles but never raise past SCAN_IMPORT_MAX_FILES, and the cap applies
  // to explicit filePaths too, not just the derived scan.
  const maxFiles =
    typeof opts.maxFiles === "number" && Number.isSafeInteger(opts.maxFiles) && opts.maxFiles > 0
      ? Math.min(opts.maxFiles, SCAN_IMPORT_MAX_FILES)
      : SCAN_IMPORT_MAX_FILES_DEFAULT;
  const root = resolve(workspaceRoot);

  // If no file list provided, scan the repo structure
  let files = filePaths ? filePaths.slice(0, maxFiles) : null;
  if (!files) {
    const structure = deriveRepoStructure(workspaceRoot);
    files = structure.files
      .filter((f) => [".js", ".mjs", ".ts", ".jsx", ".tsx"].includes(f.ext))
      .map((f) => f.relPath)
      .slice(0, maxFiles);
  }

  function addEdge(from, to) {
    if (!adjacency.has(from)) adjacency.set(from, new Set());
    adjacency.get(from).add(to);
    if (!reverseEdges.has(to)) reverseEdges.set(to, new Set());
    reverseEdges.get(to).add(from);
  }

  const importFromRe = /import\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/g;
  const requireRe = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const filePath of files) {
    try {
      // Normalize graph keys through the shared containment helper: escaping,
      // absolute, or malformed entries are skipped, and "src\\a.js" or
      // "./src/a.js" land on the same "src/a.js" node as every other export.
      const target = resolveWorkspacePath(root, filePath);
      if (!target) continue;
      const relPath = target.rel;
      // Content only: the scan never reads blobSha, so skip every git spawn.
      const { content, exists } = readLiveFile(workspaceRoot, relPath, { includeSha: false });
      if (!exists || !content) continue;

      let m;
      const importSpecs = [];
      importFromRe.lastIndex = 0;
      while ((m = importFromRe.exec(content)) !== null) {
        importSpecs.push(m[1]);
      }
      requireRe.lastIndex = 0;
      while ((m = requireRe.exec(content)) !== null) {
        importSpecs.push(m[1]);
      }

      for (const spec of importSpecs) {
        // Resolve relative specifiers
        if (spec.startsWith(".")) {
          const fromDir = dirname(resolve(root, relPath));
          const resolved = resolve(fromDir, spec);
          const relResolved = relative(root, resolved).replace(/\\/g, "/");
          if (relResolved === ".." || relResolved.startsWith("../") || isAbsolute(relResolved)) continue;
          // Try the specifier itself (with and without extensions), then bare
          // directory imports as their index file. A directory never matches:
          // candidates are checked with isRegularFile and "." resolves inside
          // the root instead of producing a leading-slash path.
          const suffixes = ["", ".js", ".mjs", ".ts", ".jsx", ".tsx", "/index.js", "/index.mjs", "/index.ts", "/index.jsx", "/index.tsx"];
          const candidates = relResolved
            ? suffixes.map((suffix) => `${relResolved}${suffix}`)
            : ["index.js", "index.mjs", "index.ts", "index.jsx", "index.tsx"];
          for (const candidate of candidates) {
            if (!candidate) continue;
            const resolvedCandidate = resolveWorkspacePath(root, candidate);
            if (!resolvedCandidate) continue;
            if (isRegularFile(resolvedCandidate.abs)) {
              addEdge(relPath, resolvedCandidate.rel);
              break;
            }
          }
        } else {
          // Bare specifier (node_modules) — record as-is for dependency tracking
          addEdge(relPath, `node_modules:${spec}`);
        }
      }
    } catch {
      // One unreadable or malformed file must never abort the whole scan.
      continue;
    }
  }

  return { adjacency, reverseEdges };
}