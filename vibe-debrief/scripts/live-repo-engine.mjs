/**
 * VibeCompass Live-Repo Engine — Zero-AI-chat git/file grounding.
 *
 * Pure functions that read git status, diffs, file contents, and blob SHAs
 * directly from disk. Every exported function accepts an explicit workspaceRoot
 * parameter. Shell calls are scoped to that root via `cwd`. No function touches
 * stdin/stdout, process.cwd(), or process.env (except for git path resolution).
 *
 * This module satisfies FR-6 (zero-AI-chat grounding), FR-7 (file+line proof),
 * FR-9 (git-hash freshness lock), and FR-10 (repo-anchored auto-derivation).
 *
 * Tier 0 latency target: <10ms for git status + blob SHA hot-path reads.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Internal helpers — git subprocess with strict workspace cwd
// ---------------------------------------------------------------------------

/**
 * Resolve the git executable. On Windows, `git` may resolve from PATH;
 * `execSync` uses the shell so shell-builtin resolution applies.
 */
function gitPath() {
  return process.env.GIT_PATH || "git";
}

/**
 * Run git with an argument vector (never a shell string) and return the full
 * result: { ok, stdout, stderr, status }. `input` is piped to stdin when given.
 */
function runGitFull(workspaceRoot, args, input) {
  try {
    const result = spawnSync(gitPath(), args, {
      cwd: resolve(workspaceRoot),
      encoding: "utf8",
      input: input === undefined ? undefined : String(input),
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      timeout: 8000,
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024
    });
    return {
      ok: result.status === 0,
      stdout: String(result.stdout || "").trimEnd(),
      stderr: String(result.stderr || "").trimEnd(),
      status: result.status
    };
  } catch {
    return { ok: false, stdout: "", stderr: "", status: null };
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
 * Validate a caller-supplied workspace-relative path. Returns
 * { rel, abs } (rel uses forward slashes) or null when the path is not a
 * plain path strictly inside the workspace: absolute, drive-letter, UNC,
 * `..` escape, NUL bytes, or a leading dash are all refused.
 */
export function resolveWorkspacePath(workspaceRoot, relPath) {
  if (typeof relPath !== "string" || relPath === "" || relPath.includes("\0")) return null;
  if (relPath.startsWith("-")) return null;
  if (isAbsolute(relPath) || /^[a-zA-Z]:/.test(relPath) || /^[\\/]/.test(relPath)) return null;
  const root = resolve(workspaceRoot);
  const abs = resolve(root, relPath);
  const rel = relative(root, abs);
  if (rel === "" || isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) return null;
  const normalized = rel.replace(/\\/g, "/");
  if (normalized.startsWith("-")) return null;
  return { rel: normalized, abs };
}

function isRegularFile(abs) {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Git status & diff
// ---------------------------------------------------------------------------

/**
 * Parse `git status --porcelain=v1 -z` output into structured entries.
 * Returns an array of { xy, relPath, origPath? } where xy is the two-char
 * status code (e.g. "M ", "??", "AM").
 */
function parsePorcelain(raw) {
  if (!raw) return [];
  // -z uses NUL as separator. Rename/copy entries are "XY new\0orig\0".
  const chunks = raw.split("\0");
  const entries = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (chunk.length < 4) continue;
    const xy = chunk.slice(0, 2);
    const path = chunk.slice(3);
    if (xy[0] === "R" || xy[0] === "C" || xy[1] === "R" || xy[1] === "C") {
      const orig = chunks[i + 1];
      i += 1;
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

/**
 * Get git status for the workspace.
 * Returns { porcelain: string, files: FileEntry[], branch: string, ahead: number, behind: number }
 * or null if not a git repo.
 */
export function getGitStatus(workspaceRoot, options = {}) {
  const { includeUntracked = true } = options;
  const porcelain = runGit(workspaceRoot, [
    "status",
    "--porcelain=v1",
    "-z",
    includeUntracked ? "" : "-uno"
  ].filter(Boolean));
  if (porcelain === null) return null;

  const branchOut = runGit(workspaceRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const branch = branchOut || "HEAD";

  let ahead = 0;
  let behind = 0;
  const trackingOut = runGit(workspaceRoot, [
    "rev-list",
    "--left-right",
    "--count",
    `${branch}...@{upstream}`
  ]);
  if (trackingOut) {
    const parts = trackingOut.split("\t");
    ahead = parseInt(parts[0], 10) || 0;
    behind = parseInt(parts[1], 10) || 0;
  }

  return {
    porcelain,
    files: parsePorcelain(porcelain),
    branch,
    ahead,
    behind
  };
}

/**
 * Get `git diff --numstat --raw` for changed files.
 * Returns { files: DiffEntry[], raw: string } or null.
 */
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

  // -z numstat: "added\tdeleted\tpath\0" or, for renames,
  // "added\tdeleted\t\0old\0new\0". Report renames once, as the new path.
  const files = [];
  const chunks = numstat.stdout.split("\0");
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk) continue;
    const parts = chunk.split("\t");
    if (parts.length < 3) continue;
    let path = parts.slice(2).join("\t");
    if (path === "") {
      path = chunks[i + 2] || "";
      i += 2;
    }
    if (!path) continue;
    files.push({
      added: parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0,
      deleted: parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0,
      path
    });
  }

  const raw = runGitFull(workspaceRoot, build(["--raw"]));
  return { files, raw: raw.ok ? raw.stdout : "" };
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

/**
 * Read a file from disk and return its content + git blob SHA.
 * Returns { content: string, blobSha: string | null, exists: boolean }.
 * Paths outside the workspace, directories, and unreadable files yield
 * { content: null, blobSha: null, exists: false } instead of throwing.
 */
export function readLiveFile(workspaceRoot, relPath) {
  const missing = { content: null, blobSha: null, exists: false };
  const target = resolveWorkspacePath(workspaceRoot, relPath);
  if (!target || !isRegularFile(target.abs)) return missing;
  let content;
  try {
    content = readFileSync(target.abs, "utf8");
  } catch {
    return missing;
  }
  const blobSha = runGit(workspaceRoot, ["hash-object", "--", target.rel]);
  return { content, blobSha: blobSha || null, exists: true };
}

/**
 * Batch-read working-tree blob SHAs (same source as getFileBlobSha) using a
 * single `git hash-object --stdin-paths` call. Untracked and unstaged-edited
 * files are covered. Returns a Map<relPath (forward slashes), blobSha>.
 */
export function batchGetBlobShas(workspaceRoot, relPaths) {
  const map = new Map();
  if (!Array.isArray(relPaths) || relPaths.length === 0) return map;
  const rels = [];
  for (const relPath of relPaths) {
    const target = resolveWorkspacePath(workspaceRoot, relPath);
    if (!target || target.rel.includes("\n") || !isRegularFile(target.abs)) continue;
    if (!rels.includes(target.rel)) rels.push(target.rel);
  }
  if (rels.length === 0) return map;
  const out = runGit(workspaceRoot, ["hash-object", "--stdin-paths"], rels.join("\n") + "\n");
  if (out === null) return map;
  const shas = out.split("\n").map((l) => l.trim());
  if (shas.length !== rels.length) return map;
  rels.forEach((rel, i) => {
    if (shas[i]) map.set(rel, shas[i]);
  });
  return map;
}

// ---------------------------------------------------------------------------
// Freshness lock
// ---------------------------------------------------------------------------

/**
 * Compute a combined freshness hash from a map of { relPath: blobSha }.
 * Any mismatch against the live disk means the view is stale.
 * Uses a simple FNV-1a-like fold — zero external deps.
 * Returns a hex string.
 */
export function computeFreshnessLock(workspaceRoot, fileShas) {
  if (!fileShas || Object.keys(fileShas).length === 0) return "empty";
  const ordered = Object.keys(fileShas).sort();
  // Simple hash: concat paths+shas and hash-object the result
  const payload = ordered.map((p) => `${p}:${fileShas[p]}`).join("\n");
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Detect which files have changed since a previous freshness snapshot.
 * Returns { changed: string[], unchanged: string[], stale: boolean }.
 */
export function detectFileChanges(workspaceRoot, sinceBlobShas) {
  if (!sinceBlobShas || Object.keys(sinceBlobShas).length === 0) {
    return { changed: [], unchanged: [], stale: false };
  }
  const currentShas = batchGetBlobShas(workspaceRoot, Object.keys(sinceBlobShas));
  const changed = [];
  const unchanged = [];
  for (const [relPath, prevSha] of Object.entries(sinceBlobShas)) {
    const curSha = currentShas.get(String(relPath).replace(/\\/g, "/"));
    if (!curSha || curSha !== prevSha) {
      changed.push(relPath);
    } else {
      unchanged.push(relPath);
    }
  }
  return { changed, unchanged, stale: changed.length > 0 };
}

// ---------------------------------------------------------------------------
// Change timeline (git log)
// ---------------------------------------------------------------------------

/**
 * Build a change timeline from recent git log.
 * Returns { commits: CommitEntry[], fileTimeline: FileTimelineEntry[] }.
 */
export function buildChangeTimeline(workspaceRoot, options = {}) {
  const { maxCommits = 20, sinceDays = 30 } = options;
  const days = Number(sinceDays);
  const count = Math.max(1, Math.floor(Number(maxCommits)) || 20);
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
        if (commit.date > existing.lastTouched) {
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
 * Skips .git, node_modules, and other common ignorable directories.
 * Returns { rootDir, dirs: string[], files: FileInfo[], packages: PackageInfo[] }.
 */
export function deriveRepoStructure(workspaceRoot) {
  const root = resolve(workspaceRoot);
  const skipDirs = new Set([
    ".git", "node_modules", ".zcode", "__pycache__", ".venv",
    "dist", "build", ".next", ".cache", "coverage", ".nyc_output"
  ]);
  const skipPatterns = [/^\./, /\.min\.(js|css)$/, /\.bundle\./];

  const dirs = new Set();
  const files = [];

  function walk(dir, depth) {
    if (depth > 4) return; // shallow scan: depth limit for repo overview
    try {
      const entries = readdirSync(dir);
      for (const name of entries) {
        const abs = join(dir, name);
        if (skipDirs.has(name)) continue;
        let s;
        try { s = statSync(abs); } catch { continue; }
        if (s.isDirectory()) {
          const relDir = relative(root, abs).replace(/\\/g, "/");
          dirs.add(relDir);
          walk(abs, depth + 1);
        } else if (s.isFile()) {
          const relPath = relative(root, abs).replace(/\\/g, "/");
          const skip = skipPatterns.some((p) => p.test(basename(relPath)));
          if (!skip) {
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
    } catch {
      // permission denied on a subdirectory — skip silently
    }
  }

  walk(root, 0);
  return { rootDir: root, dirs: [...dirs].sort(), files };
}

// ---------------------------------------------------------------------------
// Symbol extraction (lightweight regex-based, zero parser deps)
// ---------------------------------------------------------------------------

/**
 * Extract exported symbols, imports, and function/class declarations from
 * a source file. Uses regex-based heuristics — not a full parser.
 * Language is auto-detected from the file extension.
 *
 * Returns { exports: string[], imports: ImportRef[], functions: string[], classes: string[] }.
 */
export function extractFileSymbols(workspaceRoot, relPath, options = {}) {
  const content = readLiveFile(workspaceRoot, relPath).content;
  if (!content) return { exports: [], imports: [], functions: [], classes: [] };
  let m;

  const ext = extname(relPath).toLowerCase();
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
      // Imports
      const importRe = /import\s+(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s*,?\s*)*\s*(?:from\s+)?['"]([^'"]+)['"]/g;
      while ((m = importRe.exec(content)) !== null) {
        imports.push({ specifier: m[1], source: relPath });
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
        imports.push({ specifier: m[1] || m[2], source: relPath });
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
 * Returns { adjacency: Map<srcPath, Set<targetPath>>, reverseEdges: Map<targetPath, Set<srcPath>> }.
 */
export function scanImportGraph(workspaceRoot, options = {}) {
  const { filePaths = null, maxFiles = 200 } = options;
  const root = resolve(workspaceRoot);

  // If no file list provided, scan the repo structure
  let files = filePaths;
  if (!files) {
    const structure = deriveRepoStructure(workspaceRoot);
    files = structure.files
      .filter((f) => [".js", ".mjs", ".ts", ".jsx", ".tsx"].includes(f.ext))
      .map((f) => f.relPath)
      .slice(0, maxFiles);
  }

  const adjacency = new Map();
  const reverseEdges = new Map();

  function addEdge(from, to) {
    if (!adjacency.has(from)) adjacency.set(from, new Set());
    adjacency.get(from).add(to);
    if (!reverseEdges.has(to)) reverseEdges.set(to, new Set());
    reverseEdges.get(to).add(from);
  }

  const specRe = /(?:import|require)\s*(?:\([^)]*\)|['"]([^'"]+)['"])/g;
  // Simpler: match import ... from '...' and require('...')
  const importFromRe = /import\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/g;
  const requireRe = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const relPath of files) {
    const { content, exists } = readLiveFile(workspaceRoot, relPath);
    if (!exists || !content) continue;

    let m;
    const importSpecs = [];
    while ((m = importFromRe.exec(content)) !== null) {
      importSpecs.push(m[1]);
    }
    // Reset lastIndex for requireRe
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
        // Try with and without extensions
        const extensions = ["", ".js", ".mjs", ".ts", ".jsx", ".tsx", "/index.js", "/index.mjs", "/index.ts"];
        for (const ext of extensions) {
          const candidate = relResolved + ext;
          if (isRegularFile(resolve(root, candidate))) {
            addEdge(relPath, candidate);
            break;
          }
        }
      } else {
        // Bare specifier (node_modules) — record as-is for dependency tracking
        addEdge(relPath, `node_modules:${spec}`);
      }
    }
  }

  return { adjacency, reverseEdges };
}