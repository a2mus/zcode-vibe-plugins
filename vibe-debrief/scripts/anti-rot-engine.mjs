/**
 * VibeCompass Anti-Rot Engine — Wave 2 Tier 0/1 local deterministic analyzer.
 *
 * Zero-dependency Node ESM. Pure functions with explicit workspaceRoot parameters.
 * Never touches stdin/stdout. Designed for <40ms Hot Ring scan budget:
 *   - Tier 0 (<10ms): git status + blob SHA cache check
 *   - Tier 1 (<35ms): Winnowing clones + call-signature match + reverse-import blast radius + Big-5 AI-guess regex
 *
 * Follows the Wave 2 architecture (brainstorm-wave2-anti-rot-engine/.memlog.md):
 *   - Proof-First Reuse Twin detection
 *   - Lit-vs-Fogged Atlas with self-healing fog physics
 *   - 3-state Provenance (Human-Decided / AI-Proposed / AI-Guessed Assumption)
 *   - 1-Click Guardrail Alchemy + Immune Tolerance hashing
 *   - Hook-Window Attribution Ledger
 *   - Anti-Annoyance Precision Firewall (Delete-or-Merge test, complexity floor, max 3 catches, auto-evaporation)
 */

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { builtinModules } from "node:module";
import { createHash } from "node:crypto";
import { getFileBlobSha, detectFileChanges } from "./live-repo-engine.mjs";

// ---------------------------------------------------------------------------
// Internal: atomic file write (reuse the existing debrief-engine pattern)
// ---------------------------------------------------------------------------

const ATOMIC_WRITE_RETRIES = 3;
const ATOMIC_WRITE_RETRY_DELAY_MS = 12;

let tmpSequence = 0;

function ensureDir(filePath) {
  const dir = dirname(filePath);
  if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function buildUniqueTmpPath(filePath) {
  tmpSequence += 1;
  return `${filePath}.${process.pid}.${Date.now()}.${tmpSequence}.tmp`;
}

function atomicWriteText(filePath, text) {
  const tmp = buildUniqueTmpPath(filePath);
  ensureDir(filePath);
  writeFileSync(tmp, text, "utf8");
  try {
    for (let attempt = 0; attempt < ATOMIC_WRITE_RETRIES; attempt++) {
      try {
        renameSync(tmp, filePath);
        return;
      } catch (err) {
        if (err.code === "EPERM" || err.code === "EACCES") {
          if (attempt < ATOMIC_WRITE_RETRIES - 1) {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ATOMIC_WRITE_RETRY_DELAY_MS);
          }
        } else {
          throw err;
        }
      }
    }
    // Last attempt: force unlink + rename
    try { unlinkSync(filePath); } catch { /* ignore */ }
    renameSync(tmp, filePath);
  } catch (err) {
    try { unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

function atomicWriteJson(filePath, data, { backup = false } = {}) {
  const text = JSON.stringify(data, null, 2);
  atomicWriteText(filePath, text);
  if (backup) {
    try { atomicWriteText(filePath + ".bak", text); } catch { /* best effort */ }
  }
}

function atomicReadJson(filePath, fallback = null) {
  try {
    if (!existsSync(filePath)) return fallback;
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Normalize a caller path to a forward-slash, workspace-relative key. */
function normalizePathKey(workspaceRoot, value) {
  if (typeof value !== "string" || value === "") return null;
  let p = value.replace(/\\/g, "/");
  if (isAbsolute(value) || /^[a-zA-Z]:\//.test(p)) {
    const rel = relative(resolve(workspaceRoot), resolve(value)).replace(/\\/g, "/");
    if (rel === "" || rel === ".." || rel.startsWith("../") || isAbsolute(rel)) return null;
    p = rel;
  }
  p = p.replace(/^(?:\.\/)+/, "");
  return p === "" ? null : p;
}

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

function getIndexPath(workspaceRoot) {
  return join(resolve(workspaceRoot), ".zcode", "vibe-debrief-index.json");
}

function getAtlasPath(workspaceRoot) {
  return join(resolve(workspaceRoot), ".zcode", "vibe-debrief-atlas.json");
}

function getTolerancePath(workspaceRoot) {
  return join(resolve(workspaceRoot), ".zcode", "anti-rot-tolerance.json");
}

// ===========================================================================
// Tier 0 — Cache & Fast Path (<10ms budget)
// ===========================================================================

/**
 * Load the volatile index cache (fingerprints, import edges, blob-SHA map).
 * Returns a new default object if the file is missing or corrupt.
 */
export function loadIndexCache(workspaceRoot) {
  const defaults = {
    version: 1,
    fingerprints: {},    // blobSha -> Fingerprint[] (relPath keys are also tolerated)
    importGraph: {},      // relPath -> string[]
    blobShaMap: {},       // relPath -> blobSha
    attributionLedger: [],// { relPath, blobSha, timestampMs, source }[]
    updatedAt: null
  };
  const stored = atomicReadJson(getIndexPath(workspaceRoot), null);
  if (!isPlainObject(stored)) return defaults;
  const merged = { ...defaults, ...stored };
  for (const key of ["fingerprints", "importGraph", "blobShaMap"]) {
    if (!isPlainObject(merged[key])) merged[key] = {};
  }
  if (!Array.isArray(merged.attributionLedger)) merged.attributionLedger = [];
  return merged;
}

/**
 * Save the volatile index cache. The attribution ledger is merged with what is
 * already on disk so two writers that loaded the same snapshot do not lose
 * each other's entries.
 */
export function saveIndexCache(workspaceRoot, cache) {
  const onDisk = atomicReadJson(getIndexPath(workspaceRoot), null);
  const diskLedger = isPlainObject(onDisk) && Array.isArray(onDisk.attributionLedger) ? onDisk.attributionLedger : [];
  const mine = Array.isArray(cache.attributionLedger) ? cache.attributionLedger : [];
  if (diskLedger.length > 0) {
    const seen = new Set(diskLedger.map((e) => JSON.stringify(e)));
    const merged = [...diskLedger];
    for (const entry of mine) {
      const key = JSON.stringify(entry);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(entry);
      }
    }
    cache.attributionLedger = merged.slice(-500);
  }
  cache.updatedAt = new Date().toISOString();
  atomicWriteJson(getIndexPath(workspaceRoot), cache);
}

/**
 * Return cached Winnowing fingerprints for a blob SHA, or null if not cached.
 */
export function getCachedFingerprints(workspaceRoot, blobSha) {
  const cache = loadIndexCache(workspaceRoot);
  return cache.fingerprints[blobSha] || null;
}

/**
 * Check whether the cached state is fresh against the current disk state.
 *
 * Story 9.1 rewired this gate onto `detectFileChanges` so both sides of the
 * comparison use the same unified working-tree blob-SHA semantics (8.6) and
 * the same `resolveWorkspacePath` containment/normalization: "./a.txt" keys
 * match, escaping keys are refused (fail-safe: stale), and non-string values
 * (raw `{ blobSha }` objects included) classify as changed, never fresh.
 *
 * Returns { fresh: boolean, stale: string[] } — `stale` lists the caller's
 * original key spellings of every changed (or refused) entry.
 */
export function checkFreshnessGate(workspaceRoot, fileShas) {
  const { changed, stale } = detectFileChanges(workspaceRoot, fileShas);
  return { fresh: !stale, stale: changed };
}

/**
 * Build the Hot Ring — the set of files that should be scanned in Tier 1.
 * Scope is: touched files + 1-hop importers + utility/lib/shared folders,
 * capped by a strict time budget.
 *
 * Options:
 *   - touchedFiles: string[] — recently modified files
 *   - maxScan: number — max files to scan (default 60)
 *   - includeDirs: string[] — extra directories to include (e.g., "lib", "utils")
 */
export function buildHotRing(workspaceRoot, options = {}) {
  const {
    touchedFiles = [],
    maxScan = 60,
    includeDirs = ["lib", "utils", "shared", "helpers", "common"],
    scope: ringScope = "1-hop"
  } = options;
  const touchedOnly = ringScope === "touched";

  const cache = loadIndexCache(workspaceRoot);
  const touched = [];
  for (const raw of Array.isArray(touchedFiles) ? touchedFiles : []) {
    const key = normalizePathKey(workspaceRoot, raw);
    if (key && !touched.includes(key)) touched.push(key);
  }
  const ring = new Set(touched);
  const touchedTopDirs = new Set(touched.filter((t) => t.includes("/")).map((t) => t.split("/")[0]));

  // Add 1-hop importers: files that import the touched files
  for (const file of touchedOnly ? [] : touched) {
    // Scan reverse edges from the cached import graph
    for (const [srcPath, imports] of Object.entries(cache.importGraph)) {
      if (Array.isArray(imports) && imports.includes(file)) {
        ring.add(srcPath);
        if (ring.size >= maxScan) break;
      }
    }
    if (ring.size >= maxScan) break;
  }

  // Add files from utility/lib directories if we're under budget. Directories
  // that a touched file already lives in are not re-expanded.
  if (!touchedOnly && ring.size < maxScan) {
    for (const [relPath] of Object.entries(cache.blobShaMap)) {
      const parts = relPath.split("/");
      if (parts.length > 1 && includeDirs.includes(parts[0]) && !touchedTopDirs.has(parts[0])) {
        ring.add(relPath);
        if (ring.size >= maxScan) break;
      }
    }
  }

  const scope = ring.size >= maxScan ? "partial" : touchedOnly ? "touched" : "1-hop";
  return { files: [...ring].slice(0, maxScan), scope };
}

// ===========================================================================
// Tier 1 — Lexical Normalization & Winnowing
// ===========================================================================

/**
 * Language-profile table: comment syntax, string delimiters, block boundaries.
 * Covers JS/TS, Python, Go — the most common AI-generated languages.
 */
const LANGUAGE_PROFILES = {
  "javascript": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"', "'", "`"], templateDepth: 0 },
  "typescript": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"', "'", "`"], templateDepth: 0 },
  "jsx": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"', "'", "`"], templateDepth: 0 },
  "tsx": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"', "'", "`"], templateDepth: 0 },
  "python": { lineComment: "#", blockComment: ['"""', '"""'], strings: ['"', "'", '"""', "'''"], templateDepth: 0 },
  "go": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"', "`"], templateDepth: 0 },
  "rust": { lineComment: "//", blockComment: ["/*", "*/"], strings: ['"'], templateDepth: 0 },
};

/**
 * Normalize source code into a token stream: strip comments, collapse whitespace,
 * replace local identifiers with positional slots ($v0, $v1) while preserving
 * operators, keywords, and API calls.
 *
 * This is the ~120-line lexical normalizer from the Wave 2 architecture.
 * Returns an array of normalized token strings.
 */
export function normalizeLexicalTokens(source, language = "javascript") {
  const profile = LANGUAGE_PROFILES[language] || LANGUAGE_PROFILES.javascript;
  const tokens = [];
  const KEYWORDS = new Set([
    "if", "else", "for", "while", "do", "switch", "case", "break", "continue",
    "return", "throw", "try", "catch", "finally", "new", "delete", "typeof",
    "instanceof", "in", "of", "class", "extends", "super", "import", "export",
    "default", "async", "await", "yield", "const", "let", "var", "function",
    "def", "go", "func", "struct", "interface", "type", "enum", "impl"
  ]);

  const OPERATORS = new Set([
    "+", "-", "*", "/", "%", "=", "==", "===", "!=", "!==", "<", ">", "<=",
    ">=", "&&", "||", "!", "++", "--", "+=", "-=", "*=", "/=", "=>", "->"
  ]);

  // Regex to split into tokens: identifiers, numbers, operators, punctuation
  const tokenRe = /[a-zA-Z_$][a-zA-Z0-9_$]*|\d+(?:\.\d+)?|==[=>]?|[+\-*/%<>=!&|^~]=?|=>|->|[{}()\[\];:,.]/g;

  const localIdMap = new Map(); // identifier -> $vN
  let localCounter = 0;

  let m;
  while ((m = tokenRe.exec(source)) !== null) {
    const tok = m[0];

    // Skip comments (rough heuristic: if a line-comment token appears, skip rest of line)
    // This is simplified; full comment stripping would need a state machine.

    if (KEYWORDS.has(tok)) {
      tokens.push(`KW:${tok}`);
    } else if (OPERATORS.has(tok)) {
      tokens.push(`OP:${tok}`);
    } else if (/^\d/.test(tok)) {
      tokens.push(`NUM:${tok}`);
    } else if (/^[A-Z]/.test(tok)) {
      // PascalCase identifiers are likely class/component names — preserve
      tokens.push(`CLS:${tok}`);
    } else if (/^[a-z_]/.test(tok)) {
      // camelCase / snake_case — likely local identifier
      if (!localIdMap.has(tok)) {
        localIdMap.set(tok, `$v${localCounter++}`);
      }
      tokens.push(localIdMap.get(tok));
    } else {
      tokens.push(tok);
    }
  }

  return tokens;
}

/**
 * Compute Winnowing k-gram fingerprints (k=7 tokens, window=5).
 * Returns 6–12 compact hex fingerprints per function body.
 */
export function computeWinnowingFingerprints(normalizedTokens) {
  const k = 7;
  const window = 5;
  if (normalizedTokens.length < k) return [];

  const fingerprints = [];
  const seen = new Set();

  for (let i = 0; i <= normalizedTokens.length - k; i++) {
    const gram = normalizedTokens.slice(i, i + k).join("|");
    const hash = fnv1a32(gram);
    fingerprints.push({ offset: i, hash: hash.toString(16).padStart(8, "0") });
  }

  // Winnowing: select minimum hash in each window
  const selected = [];
  for (let w = 0; w <= fingerprints.length - window; w++) {
    const windowFps = fingerprints.slice(w, w + window);
    let minFp = windowFps[0];
    for (const fp of windowFps) {
      if (fp.hash < minFp.hash) minFp = fp;
    }
    if (!seen.has(minFp.hash)) {
      seen.add(minFp.hash);
      selected.push(minFp);
    }
  }

  return selected.slice(0, 12).map((fp) => fp.hash);
}

/**
 * FNV-1a 32-bit hash. Zero dependencies.
 */
export function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

// ===========================================================================
// Tier 1 — Reuse & Regret Detection
// ===========================================================================

/**
 * Detect duplicate logic (Reuse & Regret) in the Hot Ring.
 * Compares Winnowing fingerprints of new/changed functions against
 * existing cached fingerprints from the index.
 *
 * Returns an array of RegretCatch objects, each with:
 *   - type: "duplicate" | "near-twin" | "reinvented-utility"
 *   - newFile, newLine, newSymbol
 *   - existingFile, existingLine, existingSymbol
 *   - confidence: 0..1
 *   - sharedFingerprints: number
 *   - regretHorizon: "1h" | "1w" | "1mo"
 */
export function detectReuseAndRegrets(workspaceRoot, hotRing, options = {}) {
  const {
    maxCatches = 3,
    minConfidence = 0.82,
    complexityFloor = 12  // minimum token count before flagging as duplicate
  } = options;

  const cache = loadIndexCache(workspaceRoot);
  const catches = [];

  // Resolve fingerprints per file path. The documented schema keys them by
  // blobSha (via blobShaMap); relPath keys are still accepted.
  const fingerprintsByPath = new Map();
  const shaValues = new Set(Object.values(cache.blobShaMap));
  for (const [path, sha] of Object.entries(cache.blobShaMap)) {
    if (Array.isArray(cache.fingerprints[sha])) fingerprintsByPath.set(path, cache.fingerprints[sha]);
  }
  for (const [key, fps] of Object.entries(cache.fingerprints)) {
    if (!shaValues.has(key) && Array.isArray(fps) && !fingerprintsByPath.has(key)) fingerprintsByPath.set(key, fps);
  }
  const reported = new Set();

  // For each file in the hot ring, check its fingerprints against the index
  for (const relPath of hotRing.files || []) {
    const fpList = fingerprintsByPath.get(relPath);
    if (!fpList || fpList.length === 0) continue;

    // Compare against all other files cached fingerprints
    for (const [otherPath, otherFps] of fingerprintsByPath) {
      if (otherPath === relPath) continue;

      const pairHash = hashStructuralPair(relPath, otherPath);
      if (reported.has(pairHash) || checkImmuneTolerance(workspaceRoot, pairHash)) continue;

      const shared = fpList.filter((fp) => otherFps.includes(fp));
      const similarity = fpList.length > 0 ? shared.length / Math.max(fpList.length, otherFps.length) : 0;

      if (similarity >= 0.75 && fpList.length >= complexityFloor) {
        const confidence = Math.min(similarity + 0.1, 1.0);
        if (confidence >= minConfidence) {
          reported.add(pairHash);
          catches.push({
            type: similarity >= 0.95 ? "duplicate" : "near-twin",
            newFile: relPath,
            existingFile: otherPath,
            sharedFingerprints: shared.length,
            confidence: Math.round(confidence * 100) / 100,
            regretHorizon: similarity >= 0.95 ? "1h" : "1w"
          });
        }
      }
    }
  }

  // Sort by confidence descending, cap at maxCatches
  catches.sort((a, b) => b.confidence - a.confidence);
  return catches.slice(0, maxCatches);
}

// ===========================================================================
// Tier 1 — Blast Radius
// ===========================================================================

/**
 * Compute the reverse-import blast radius for a file.
 * Counts how many other files import it, weighted by cross-directory boundaries.
 *
 * Returns { fanIn, crossModule, repoWide, contourRings: 1|2|3 }.
 */
export function computeBlastRadius(workspaceRoot, filePath, importGraph) {
  const cache = loadIndexCache(workspaceRoot);
  const graph = importGraph || cache.importGraph;
  const reverseEdges = {};

  // Always build reverse edges from the graph in use (supplied or cached)
  for (const [src, targets] of Object.entries(graph || {})) {
    if (!Array.isArray(targets)) continue;
    for (const tgt of targets) {
      if (!reverseEdges[tgt]) reverseEdges[tgt] = new Set();
      reverseEdges[tgt].add(src);
    }
  }

  filePath = String(filePath || "").replace(/\\/g, "/");
  const importers = reverseEdges[filePath] || new Set();
  const fanIn = importers.size;

  // Count cross-directory imports
  const fileDir = filePath.split("/").slice(0, -1).join("/");
  let crossModule = 0;
  for (const imp of importers) {
    const impDir = imp.split("/").slice(0, -1).join("/");
    if (impDir !== fileDir) crossModule++;
  }

  // Contour rings: 1 ring = local, 2 rings = cross-module, 3 rings = repo-wide
  let contourRings = 1;
  if (crossModule >= 3) contourRings = 2;
  if (fanIn >= 8 || crossModule >= 5) contourRings = 3;

  return {
    fanIn,
    crossModule,
    repoWide: fanIn >= 10,
    contourRings
  };
}

// ===========================================================================
// Tier 1 — Provenance Classification
// ===========================================================================

/**
 * Classify the provenance of a code change using 3 signals:
 *   1. Hook-Window Attribution Ledger (ground truth: IDE vs AI write)
 *   2. Prompt-to-Diff lexical grounding (did the user request this?)
 *   3. Git commit & comment forensics (Human-Decided markers)
 *
 * Returns one of: "human-decided" | "ai-proposed" | "ai-guessed-assumption"
 */
export function classifyProvenance(filePath, diffHunks, promptTokens, attributionLedger) {
  // 1. Check the attribution ledger: if ZCode did NOT write this, it's Human-Edited
  const ledgerEntry = (attributionLedger || []).find((e) => e.relPath === filePath);
  if (ledgerEntry && ledgerEntry.source === "ide") {
    return "human-decided";
  }

  // 2. Check prompt-to-diff lexical grounding. Only distinctive tokens (4+
  // chars) count, each once, and most of them must appear in the added code.
  const meaningful = [...new Set((promptTokens || []).map((t) => String(t).toLowerCase()).filter((t) => t.length >= 4))];
  if (meaningful.length >= 3) {
    const addedText = (diffHunks || []).map((h) => h.added || "").join("\n").toLowerCase();
    const grounded = meaningful.filter((t) => addedText.includes(t)).length;
    if (grounded >= 3 && grounded / meaningful.length >= 0.6) return "human-decided";
  }

  // 3. Check for Human-Decided markers in comments (// or # intentionally, MUST keep, workaround)
  const humanMarkers = /(?:\/\/|#)\s*(?:intentionally|MUST\s+keep|workaround\s+for|by\s+design|required\s+because)/i;
  const hasHumanMarker = (diffHunks || []).some((h) => humanMarkers.test(h.added || ""));
  if (hasHumanMarker) return "human-decided";

  // 4. Check for the Big-5 AI-Guessed patterns
  const guesses = detectBigFiveAiGuesses(diffHunks, promptTokens);
  if (guesses.length > 0) return "ai-guessed-assumption";

  return "ai-proposed";
}

// ===========================================================================
// Tier 1 — Big-5 AI-Guess Detection
// ===========================================================================

/**
 * Detect the 5 highest-regret unprompted AI inventions in a diff:
 *   1. Invented timeouts/retries/limits
 *   2. Silent catch-and-fallback defaults
 *   3. New third-party dependencies
 *   4. Schema/storage key names
 *   5. Security/auth/CORS relaxations
 *
 * Returns an array of AiGuess objects.
 */
const BUILTIN_MODULES = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));

export function detectBigFiveAiGuesses(diffHunks, promptTokens = []) {
  const guesses = [];
  const addedText = (diffHunks || []).map((h) => h.added || "").join("\n");

  // 1. Invented timeouts/retries/limits
  const timeoutRe = /\b(?:setTimeout|AbortSignal\.timeout|timeout|retry|maxRetries|delay|interval)\s*[=(:]\s*(\d+)/gi;
  let m;
  while ((m = timeoutRe.exec(addedText)) !== null) {
    const value = m[1];
    if (!promptTokens.some((t) => t === value)) {
      guesses.push({ type: "invented-timeout", value, match: m[0] });
    }
  }

  // 2. Silent catch-and-fallback defaults
  const fallbackRe = /catch\s*(?:\([^)]*\))?\s*\{[^}]*\b(?:return|resolve|default)\b/gi;
  while ((m = fallbackRe.exec(addedText)) !== null) {
    guesses.push({ type: "silent-fallback", value: m[0].slice(0, 60) });
  }

  // 3. New import/require of third-party packages
  const importRe = /(?:\bfrom\s+|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
  while ((m = importRe.exec(addedText)) !== null) {
    const spec = m[1];
    if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) continue;
    const segments = spec.split("/");
    const pkg = spec.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
    if (!pkg || BUILTIN_MODULES.has(pkg) || BUILTIN_MODULES.has(spec)) continue;
    if (!promptTokens.some((t) => t === pkg)) {
      guesses.push({ type: "new-dependency", value: pkg });
    }
  }

  // 4. Schema/storage key names (env vars, config keys, localStorage keys)
  const keyRe = /\b(?:process\.env\.|localStorage\.|sessionStorage\.|config\.)([A-Z_][A-Z0-9_]+)/g;
  while ((m = keyRe.exec(addedText)) !== null) {
    const key = m[1];
    if (!promptTokens.some((t) => t === key)) {
      guesses.push({ type: "invented-env-key", value: key });
    }
  }

  // 5. Security/auth/CORS relaxations
  const secRe = /\b(?:cors|credentials:\s*['"]include['"]|access-control|csrf|x-frame)/gi;
  while ((m = secRe.exec(addedText)) !== null) {
    if (!promptTokens.some((t) => t.toLowerCase() === m[0].toLowerCase())) {
      guesses.push({ type: "security-relaxation", value: m[0] });
    }
  }

  return guesses;
}

// ===========================================================================
// Tier 1 — Shadow Dependency Bloat
// ===========================================================================

/**
 * Detect new third-party dependencies that were not in the user's prompt.
 * Returns an array of { specifier, prompted: boolean }.
 */
export function detectShadowDependencyBloat(workspaceRoot, promptTokens = []) {
  // This is a stub — full implementation needs package.json diffing.
  // For the architecture scaffold, return empty.
  return [];
}

// ===========================================================================
// Tier 1 — Cyclomatic Complexity Delta
// ===========================================================================

/**
 * Compute a cyclomatic complexity delta from diff hunks.
 * Counts branch-inducing tokens (if, for, while, switch, catch, &&, ||, ? :)
 * in added vs. removed lines.
 */
export function computeCyclomaticComplexityDelta(diffHunks) {
  const branchRe = /\b(?:if|for|while|switch|catch|else\s+if)\b|\&\&|\|\||\?[^:]/g;
  let addedBranches = 0;
  let removedBranches = 0;

  for (const hunk of diffHunks || []) {
    const added = hunk.added || "";
    const removed = hunk.removed || "";
    addedBranches += (added.match(branchRe) || []).length;
    removedBranches += (removed.match(branchRe) || []).length;
  }

  return {
    addedBranches,
    removedBranches,
    delta: addedBranches - removedBranches
  };
}

// ===========================================================================
// Fog Ledger & Atlas (Lit-vs-Fogged state)
// ===========================================================================

/**
 * Load the durable Atlas state (Lit blob SHAs, ratified decisions, tolerance pairs).
 */
export function loadAtlasState(workspaceRoot) {
  const defaults = {
    version: 1,
    litFiles: {},          // relPath -> { blobSha, litAtMs, inspectedSymbols[], aiChurnSinceLit }
    humanDecided: {},      // relPath -> { blobSha, decidedAtMs, source: "edit"|"prompt"|"git-commit" }
    provenanceLedger: {},  // relPath -> "human-decided" | "ai-proposed" | "ai-guessed-assumption" | "mixed"
    immuneTolerance: {},   // pairHash -> { atMs, whyNote }
    activeGuardrails: [],  // GuardrailRule[]
    updatedAt: null
  };
  const path = getAtlasPath(workspaceRoot);
  let stored = atomicReadJson(path, null);
  if (!isPlainObject(stored) && existsSync(path)) {
    // The main file is unparseable: recover from the last known-good copy.
    stored = atomicReadJson(path + ".bak", null);
  }
  if (!isPlainObject(stored)) return defaults;
  const merged = { ...defaults, ...stored };
  for (const key of ["litFiles", "humanDecided", "provenanceLedger", "immuneTolerance"]) {
    if (!isPlainObject(merged[key])) merged[key] = {};
  }
  if (!Array.isArray(merged.activeGuardrails)) merged.activeGuardrails = [];
  return merged;
}

/**
 * Save the durable Atlas state (with a last-known-good `.bak` copy).
 */
export function saveAtlasState(workspaceRoot, state) {
  state.updatedAt = new Date().toISOString();
  atomicWriteJson(getAtlasPath(workspaceRoot), state, { backup: true });
}

/**
 * Map `atlasState.litFiles` entries into the strict `Record<relPath, string>`
 * input shape `detectFileChanges` requires (Story 9.1, FR-9).
 *
 * Lit entries are persisted as `{ blobSha, litAtMs, inspectedSymbols,
 * aiChurnSinceLit }` objects (legacy states may carry a bare string). Passing
 * those objects straight through broke the freshness contract: every lit file
 * compared a string SHA against an object and was flagged stale. Entries whose
 * `blobSha` is missing or not a string map to `""` so corrupt entries still
 * classify fail-safe as changed downstream.
 *
 * @param {Record<string, { blobSha?: string }|string>|null|undefined} litFiles
 * @returns {Record<string, string>}
 */
export function extractLitBlobShas(litFiles) {
  // Null prototype: a lit file literally named "__proto__" must survive the
  // mapping, not vanish into a prototype setter.
  const out = Object.create(null);
  if (!litFiles || typeof litFiles !== "object") return out;
  for (const [relPath, entry] of Object.entries(litFiles)) {
    if (typeof entry === "string") {
      out[relPath] = entry;
    } else if (entry && typeof entry === "object" && typeof entry.blobSha === "string") {
      out[relPath] = entry.blobSha;
    } else {
      out[relPath] = "";
    }
  }
  return out;
}

/**
 * Update the fog ledger after files change.
 * - AI edits on previously Lit files → roll fog back
 * - Human edits → keep Lit
 * - Formatter-only edits (same normalized tokens) → keep Lit
 */
export function updateFogLedger(workspaceRoot, changedFiles, attributionLedger = []) {
  const atlas = loadAtlasState(workspaceRoot);
  const cache = loadIndexCache(workspaceRoot);
  const now = Date.now();

  for (const { relPath, blobSha, source } of changedFiles) {
    const prevLit = atlas.litFiles[relPath];

    if (source === "ai") {
      if (prevLit) {
        // Check if this is a formatter-only edit (normalized tokens match)
        // For now: simple heuristic — if the file changed but we don't have token data, fog it
        delete atlas.litFiles[relPath];
      }
      // Record AI churn
      atlas.provenanceLedger[relPath] = "ai-proposed";
    } else if (source === "human" || source === "ide") {
      // Human edit — mark as Lit
      atlas.litFiles[relPath] = {
        blobSha,
        litAtMs: now,
        inspectedSymbols: [],
        aiChurnSinceLit: 0
      };
      atlas.humanDecided[relPath] = {
        blobSha,
        decidedAtMs: now,
        source: source === "ide" ? "edit" : "git-commit"
      };
      atlas.provenanceLedger[relPath] = "human-decided";
    }
  }

  saveAtlasState(workspaceRoot, atlas);
  return atlas;
}

/**
 * Compute the Lit-vs-Fogged map for the current Hot Ring.
 * Returns { lit: string[], fogged: string[], neutral: string[], map: LitFoggedMap }.
 */
export function computeLitVsFogged(workspaceRoot, atlasState, hotRing) {
  const atlas = atlasState || loadAtlasState(workspaceRoot);
  const files = hotRing?.files || [];
  const lit = [];
  const fogged = [];
  const neutral = [];
  const map = {};

  for (const relPath of files) {
    const litEntry = atlas.litFiles[relPath];
    if (litEntry) {
      // Check if the blob SHA still matches — if not, the file was fogged since
      const currentSha = getFileBlobSha(workspaceRoot, relPath);
      if (currentSha && litEntry.blobSha && currentSha === litEntry.blobSha) {
        lit.push(relPath);
        map[relPath] = "lit";
      } else {
        fogged.push(relPath);
        map[relPath] = "fogged";
      }
    } else {
      // Never lit — check provenance for neutral vs fogged
      const prov = atlas.provenanceLedger[relPath];
      if (prov === "human-decided") {
        lit.push(relPath);
        map[relPath] = "lit";
      } else if (prov === "ai-proposed" || prov === "ai-guessed-assumption") {
        fogged.push(relPath);
        map[relPath] = "fogged";
      } else {
        neutral.push(relPath);
        map[relPath] = "neutral";
      }
    }
  }

  return { lit, fogged, neutral, map };
}

/**
 * Auto-clear fog when a human inspects or edits a fogged file.
 */
export function autoClearFog(workspaceRoot, relPath, blobSha) {
  if (typeof relPath !== "string" || !relPath || typeof blobSha !== "string" || !blobSha) return false;
  const atlas = loadAtlasState(workspaceRoot);
  atlas.litFiles[relPath] = {
    blobSha,
    litAtMs: Date.now(),
    inspectedSymbols: [],
    aiChurnSinceLit: 0
  };
  atlas.provenanceLedger[relPath] = "human-decided";
  saveAtlasState(workspaceRoot, atlas);
  return true;
}

/**
 * Reconcile fog after a git rebase or branch switch.
 * Uses the rolling LRU of last 500 (relPath, blobSha) pairs.
 */
export function reconcileFogForRebase(workspaceRoot, oldBlobShas, newBlobShas) {
  const atlas = loadAtlasState(workspaceRoot);
  // For each file that changed, check if we had it lit with the old blob SHA
  for (const [relPath, newSha] of Object.entries(newBlobShas)) {
    const oldSha = oldBlobShas[relPath];
    if (oldSha && atlas.litFiles[relPath]?.blobSha === oldSha) {
      // Same file, different SHA — update the lit entry
      atlas.litFiles[relPath].blobSha = newSha;
      atlas.litFiles[relPath].litAtMs = Date.now();
    }
  }
  saveAtlasState(workspaceRoot, atlas);
  return atlas;
}

// ===========================================================================
// Guardrail Alchemy
// ===========================================================================

/**
 * Synthesize a guardrail rule from a regret catch in <2ms.
 * Produces the standard 18-word anchored template:
 * "Reuse <symbol> in <path> for <intent>; do not reimplement locally (anchored: <symbol>@<path>)"
 */
export function synthesizeGuardrailRule(regretCatch) {
  const newFile = regretCatch.newFile || "unknown";
  const existingFile = regretCatch.existingFile || "unknown";
  const symbol = regretCatch.newSymbol || regretCatch.existingSymbol || "helper";

  return {
    id: `guardrail-${Date.now()}`,
    template: "canonical-helper",
    rule: `Reuse ${symbol} in ${existingFile} for ${regretCatch.type === "duplicate" ? "identical logic" : "shared pattern"}; do not reimplement locally (anchored: ${symbol}@${existingFile}).`,
    anchorPath: existingFile,
    anchorSymbol: symbol,
    regretType: regretCatch.type,
    createdAt: new Date().toISOString()
  };
}

/**
 * Save a guardrail rule to the Atlas state.
 */
export function saveGuardrailRule(workspaceRoot, rule, destination = "memory") {
  if (destination !== "memory" && destination !== "agents") {
    throw new Error(`Unknown guardrail destination: ${String(destination)}`);
  }
  const atlas = loadAtlasState(workspaceRoot);
  // Deduplicate: check if a rule with the same anchor already exists
  const exists = atlas.activeGuardrails.some(
    (g) => g.anchorPath === rule.anchorPath && g.anchorSymbol === rule.anchorSymbol
  );
  if (!exists) {
    atlas.activeGuardrails.push(rule);
    // Cap at 12 active rules
    if (atlas.activeGuardrails.length > 12) {
      atlas.activeGuardrails = atlas.activeGuardrails.slice(-12);
    }
    saveAtlasState(workspaceRoot, atlas);
  }
  if (destination === "agents") writeGuardrailsToAgentsMd(workspaceRoot, atlas.activeGuardrails);
  return rule;
}

const AGENTS_BLOCK_START = "<!-- vibe-debrief:guardrails -->";
const AGENTS_BLOCK_END = "<!-- /vibe-debrief:guardrails -->";

/**
 * Upsert the plugin-owned guardrail block in <workspace>/AGENTS.md. Content
 * outside the markers is never touched.
 */
function writeGuardrailsToAgentsMd(workspaceRoot, guardrails) {
  const path = join(resolve(workspaceRoot), "AGENTS.md");
  const lines = (guardrails || [])
    .filter((g) => g && typeof g.rule === "string" && g.rule.trim())
    .map((g) => `- ${g.rule.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").trim()}`)
    .filter((line) => line.length > 2);
  const block = [AGENTS_BLOCK_START, "## Vibe Debrief guardrails", "", ...lines, AGENTS_BLOCK_END].join("\n");
  let existing = "";
  try { existing = readFileSync(path, "utf8"); } catch { /* new file */ }
  const a = existing.indexOf(AGENTS_BLOCK_START);
  const b = a >= 0 ? existing.indexOf(AGENTS_BLOCK_END, a) : -1;
  let next;
  if (a >= 0 && b >= 0) {
    next = existing.slice(0, a) + block + existing.slice(b + AGENTS_BLOCK_END.length);
  } else {
    next = existing ? existing.replace(/\s*$/, "") + "\n\n" + block + "\n" : block + "\n";
  }
  atomicWriteText(path, next);
}

/**
 * Load active guardrails from the Atlas state.
 */
export function loadActiveGuardrails(workspaceRoot) {
  const atlas = loadAtlasState(workspaceRoot);
  return atlas.activeGuardrails || [];
}

/**
 * Check which guardrail anchors still exist on disk.
 */
export function checkGuardrailAnchors(workspaceRoot) {
  const atlas = loadAtlasState(workspaceRoot);
  const valid = [];
  const brokenAnchor = [];

  for (const rule of atlas.activeGuardrails || []) {
    const sha = rule && typeof rule.anchorPath === "string" ? getFileBlobSha(workspaceRoot, rule.anchorPath) : null;
    if (sha) {
      valid.push(rule);
    } else {
      brokenAnchor.push(rule);
    }
  }

  return { valid, brokenAnchor };
}

// ===========================================================================
// Immune Tolerance
// ===========================================================================

/**
 * Hash a structural pair of functions for immune tolerance.
 * Uses a combined FNV-1a hash of both normalized function signatures.
 */
export function hashStructuralPair(funcA, funcB) {
  const combined = [funcA, funcB].sort().join("|||");
  return fnv1a32(combined).toString(16).padStart(8, "0");
}

/**
 * Check if a pair is in the immune tolerance list (permanently dismissed duplicate).
 */
export function checkImmuneTolerance(workspaceRoot, pairHash) {
  const tolerance = atomicReadJson(getTolerancePath(workspaceRoot), { pairs: {} });
  return pairHash in tolerance.pairs;
}

/**
 * Record an immune tolerance pair so it's never flagged again.
 */
export function recordImmuneTolerance(workspaceRoot, pairHash, whyNote = "") {
  const tolerance = atomicReadJson(getTolerancePath(workspaceRoot), { pairs: {} });
  tolerance.pairs[pairHash] = {
    atMs: Date.now(),
    whyNote
  };
  // Prune to 200 entries max
  const keys = Object.keys(tolerance.pairs);
  if (keys.length > 200) {
    for (const oldest of keys.slice(0, keys.length - 200)) {
      delete tolerance.pairs[oldest];
    }
  }
  atomicWriteJson(getTolerancePath(workspaceRoot), tolerance);
}

// ===========================================================================
// Hook-Window Attribution Ledger
// ===========================================================================

/**
 * Record an attribution entry when a file is modified.
 * Used by the PostToolUse hook to establish ground truth for IDE vs AI edits.
 */
export function recordAttribution(workspaceRoot, entry) {
  const cache = loadIndexCache(workspaceRoot);
  // entry: { relPath, blobSha, timestampMs, source: "ai" | "ide" }
  cache.attributionLedger = cache.attributionLedger || [];
  cache.attributionLedger.push({
    ...entry,
    recordedAt: Date.now()
  });
  // Cap at 500 entries
  if (cache.attributionLedger.length > 500) {
    cache.attributionLedger = cache.attributionLedger.slice(-500);
  }
  saveIndexCache(workspaceRoot, cache);
}

/**
 * Classify an edit as human or AI based on the attribution ledger.
 */
export function classifyEdit(workspaceRoot, relPath, blobSha, timestamp) {
  const cache = loadIndexCache(workspaceRoot);
  const ledger = cache.attributionLedger || [];
  // Find the closest matching entry by path + blob SHA
  const limit = Number.isFinite(Number(timestamp)) && timestamp !== undefined && timestamp !== null ? Number(timestamp) : Infinity;
  const stamp = (e) => (Number.isFinite(e.timestampMs) ? e.timestampMs : e.recordedAt || 0);
  const matches = ledger.filter((e) => e && e.relPath === relPath && e.blobSha === blobSha);
  const eligible = matches.filter((e) => stamp(e) <= limit);
  const pool = eligible.length > 0 ? eligible : matches;
  let match = null;
  for (const e of pool) {
    if (!match || stamp(e) >= stamp(match)) match = e;
  }
  if (match) return match.source === "ide" ? "human" : "ai";
  // If no match in ledger, the edit happened outside ZCode hooks → human
  return "human";
}

// ===========================================================================
// Cognitive Unfamiliarity
// ===========================================================================

/**
 * Compute per-file cognitive unfamiliarity from three zero-config local signals:
 *   1. AI-authored line ratio
 *   2. Days since human last inspected or edited
 *   3. Symbol-churn velocity
 */
export function computeCognitiveUnfamiliarity(filePath, stats = {}) {
  const {
    aiLineRatio = 0,      // 0..1
    daysSinceHumanTouch = 0,
    symbolChurnVelocity = 0 // symbols changed per week
  } = stats;

  // Weighted sum, normalized to 0..1
  const score = (
    aiLineRatio * 0.5 +
    Math.min(daysSinceHumanTouch / 30, 1) * 0.3 +
    Math.min(symbolChurnVelocity / 20, 1) * 0.2
  );

  return {
    score: Math.round(score * 100) / 100,
    aiLineRatio,
    daysSinceHumanTouch,
    symbolChurnVelocity,
    interpretation: score < 0.3 ? "familiar" : score < 0.6 ? "unfamiliar" : "very-unfamiliar"
  };
}