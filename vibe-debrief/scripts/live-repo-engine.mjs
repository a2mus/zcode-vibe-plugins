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

import { execSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";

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
 * Run a git command inside `workspaceRoot` and return trimmed stdout, or null
 * if the command fails (non-zero exit, not a git repo, etc.).
 */
function runGit(workspaceRoot, args) {
  try {
    const result = execSync([gitPath(), ...args].join(" "), {
      cwd: resolve(workspaceRoot),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 8000,
      windowsHide: true
    });
    return String(result).trimEnd();
  } catch {
    return null;
  }
}

/**
 * Run a git command returning { ok, stdout, stderr, status }.
 * Safer for commands where empty output is normal (e.g. diff on clean tree).
 */
function runGitFull(workspaceRoot, args) {
  try {
    const result = spawnSync(gitPath(), args, {
      cwd: resolve(workspaceRoot),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 8000,
      windowsHide: true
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
  // -z uses NUL as separator; split on NUL
  const chunks = raw.split("\0").filter(Boolean);
  const entries = [];
  for (const chunk of chunks) {
    if (chunk.length < 3) continue;
    const xy = chunk.slice(0, 2);
    let rest = chunk.slice(3); // skip space after status
    // Rename: "R  orig\0new" — orig appears before the NUL we already split on,
    // so the next chunk is the new path.
    if (xy.startsWith("R")) {
      const nextIdx = chunks.indexOf(chunk) + 1;
      const newPath = nextIdx < chunks.length ? chunks[nextIdx] : rest;
      entries.push({ xy, relPath: newPath, origPath: rest });
    } else {
      entries.push({ xy, relPath: rest });
    }
  }
  return entries;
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
  const args = ["diff", "--numstat", "--raw"];
  if (staged) args.push("--staged");
  args.push(baseRef);

  const result = runGitFull(workspaceRoot, args);
  if (!result.ok) return null;

  const files = [];
  const lines = result.stdout.split("\n").filter(Boolean);
  for (const line of lines) {
    // numstat lines: "added\tdeleted\tpath"
    const parts = line.split("\t");
    if (parts.length === 3) {
      files.push({
        added: parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0,
        deleted: parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0,
        path: parts[2]
      });
    }
  }

  return { files, raw: result.stdout };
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
  const absPath = resolve(workspaceRoot, relPath);
  if (!existsSync(absPath)) return null;
  const sha = runGit(workspaceRoot, ["hash-object", relPath]);
  return sha || null;
}

/**
 * Read a file from disk and return its content + git blob SHA.
 * Returns { content: string, blobSha: string | null, exists: boolean }.
 */
export function readLiveFile(workspaceRoot, relPath) {
  const absPath = resolve(workspaceRoot, relPath);
  if (!existsSync(absPath)) {
    return { content: null, blobSha: null, exists: false };
  }
  const content = readFileSync(absPath, "utf8");
  const blobSha = runGit(workspaceRoot, ["hash-object", "--stdin"], {
    // hash-object --stdin reads from stdin, so we pipe
  });
  // Use hash-object on the actual path for consistency
  const sha = runGit(workspaceRoot, ["hash-object", relPath]);
  return { content, blobSha: sha, exists: true };
}

/**
 * Batch-read blob SHAs for multiple files using a single `git ls-files -s` call.
 * Much faster than individual hash-object calls.
 * Returns a Map<relPath, blobSha>.
 */
export function batchGetBlobShas(workspaceRoot, relPaths) {
  if (!relPaths || relPaths.length === 0) return new Map();
  const out = runGit(workspaceRoot, [
    "ls-files",
    "-s",
    "--",
    ...relPaths
  ]);
  const map = new Map();
  if (!out) return map;
  for (const line of out.split("\n")) {
    // format: "100644 <sha> 0\t<path>"
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 4) {
      map.set(parts[3], parts[1]);
    }
  }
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
  const sha = runGit(workspaceRoot, ["hash-object", "--stdin"]);
  // git hash-object --stdin needs piped input; use the path-based approach instead
  // Write to a temp approach via direct computation:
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
    const curSha = currentShas.get(relPath);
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
  const since = sinceDays ? `--since="${sinceDays} days ago"` : "";
  const logOut = runGit(workspaceRoot, [
    "log",
    `-${maxCommits}`,
    "--format=%H%x00%an%x00%ae%x00%aI%x00%s",
    since,
    "--name-only"
  ].filter(Boolean));

  if (!logOut) return { commits: [], fileTimeline: [] };

  const commits = [];
  const fileTimeline = new Map(); // relPath -> { lastTouched, commitCount, authors }

  const blocks = logOut.split("\n\n").filter(Boolean);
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
      let m;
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
        let relResolved = relative(root, resolved).replace(/\\/g, "/");
        // Try with and without extensions
        const extensions = ["", ".js", ".mjs", ".ts", ".jsx", ".tsx", "/index.js", "/index.mjs", "/index.ts"];
        for (const ext of extensions) {
          const candidate = relResolved + ext;
          if (existsSync(resolve(root, candidate))) {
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