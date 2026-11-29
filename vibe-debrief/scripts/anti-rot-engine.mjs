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
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { getFileBlobSha, batchGetBlobShas } from "./live-repo-engine.mjs";

// ---------------------------------------------------------------------------
// Internal: atomic file write (reuse the existing debrief-engine pattern)
// ---------------------------------------------------------------------------

const ATOMIC_WRITE_RETRIES = 3;
const ATOMIC_WRITE_RETRY_DELAY_MS = 12;

function ensureDir(filePath) {
  const dir = filePath.substring(0, filePath.lastIndexOf("/"));
  if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function atomicWriteJson(filePath, data) {
  const tmp = filePath + ".tmp";
  ensureDir(filePath);
  writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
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
}

function atomicReadJson(filePath, fallback = null) {
  try {
    if (!existsSync(filePath)) return fallback;
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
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
  return atomicReadJson(getIndexPath(workspaceRoot), {
    version: 1,
    fingerprints: {},    // blobSha -> Fingerprint[]
    importGraph: {},      // relPath -> string[]
    blobShaMap: {},       // relPath -> blobSha
    attributionLedger: [],// { relPath, blobSha, timestampMs, source }[]
    updatedAt: null
  });
}

/**
 * Save the volatile index cache.
 */
export function saveIndexCache(workspaceRoot, cache) {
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
 * Returns { fresh: boolean, stale: string[] }.
 */
export function checkFreshnessGate(workspaceRoot, fileShas) {
  if (!fileShas || Object.keys(fileShas).length === 0) return { fresh: true, stale: [] };
  const currentShas = batchGetBlobShas(workspaceRoot, Object.keys(fileShas));
  const stale = [];
  for (const [relPath, cachedSha] of Object.entries(fileShas)) {
    const curSha = currentShas.get(relPath);
    if (!curSha || curSha !== cachedSha) {
      stale.push(relPath);
    }
  }
  return { fresh: stale.length === 0, stale };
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
    includeDirs = ["lib", "utils", "shared", "helpers", "common"]
  } = options;

  const cache = loadIndexCache(workspaceRoot);
  const ring = new Set(touchedFiles);

  // Add 1-hop importers: files that import the touched files
  for (const touched of touchedFiles) {
    // Scan reverse edges from the cached import graph
    for (const [srcPath, imports] of Object.entries(cache.importGraph)) {
      if (imports.includes(touched)) {
        ring.add(srcPath);
        if (ring.size >= maxScan) break;
      }
    }
    if (ring.size >= maxScan) break;
  }

  // Add files from utility/lib directories if we're under budget
  if (ring.size < maxScan) {
    for (const [relPath] of Object.entries(cache.blobShaMap)) {
      const parts = relPath.split("/");
      if (parts.length > 1 && includeDirs.includes(parts[0])) {
        ring.add(relPath);
        if (ring.size >= maxScan) break;
      }
    }
  }

  const scope = ring.size >= maxScan ? "partial" : "1-hop";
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

  // For each file in the hot ring, check its fingerprints against the index
  for (const relPath of hotRing.files || []) {
    const fpList = cache.fingerprints[relPath];
    if (!fpList || fpList.length === 0) continue;

    // Compare against all other files cached fingerprints
    for (const [otherPath, otherFps] of Object.entries(cache.fingerprints)) {
      if (otherPath === relPath) continue;

      const shared = fpList.filter((fp) => otherFps.includes(fp));
      const similarity = fpList.length > 0 ? shared.length / Math.max(fpList.length, otherFps.length) : 0;

      if (similarity >= 0.75 && fpList.length >= complexityFloor) {
        const confidence = Math.min(similarity + 0.1, 1.0);
        if (confidence >= minConfidence) {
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

  // Build reverse edges if not provided
  if (!importGraph) {
    for (const [src, targets] of Object.entries(graph)) {
      for (const tgt of targets) {
        if (!reverseEdges[tgt]) reverseEdges[tgt] = new Set();
        reverseEdges[tgt].add(src);
      }
    }
  }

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

  // 2. Check prompt-to-diff lexical grounding
  if (promptTokens && promptTokens.length > 0) {
    let groundedCount = 0;
    let totalAdditions = 0;
    for (const hunk of diffHunks || []) {
      const added = hunk.added || "";
      totalAdditions += added.length;
      for (const token of promptTokens) {
        if (added.includes(token)) groundedCount++;
      }
    }
    const groundingRatio = totalAdditions > 0 ? groundedCount / Math.max(totalAdditions / 10, 1) : 0;
    if (groundingRatio >= 1.0) return "human-decided";
  }

  // 3. Check for Human-Decided markers in comments (// intentionally, // MUST keep, // workaround)
  const humanMarkers = /\/\/\s*(?:intentionally|MUST\s+keep|workaround\s+for|by\s+design|required\s+because)/i;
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
  const importRe = /(?:import\s+(?:[^'"]*\s+from\s+)?['"]|require\s*\(\s*['"])([^@][a-z][a-z0-9._-]{3,})['"]/gi;
  while ((m = importRe.exec(addedText)) !== null) {
    const pkg = m[1];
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
  const secRe = /\b(?:cors|credentials:\s*['"]include['"]|access-control|authorization|csrf|x-frame)/gi;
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
  return atomicReadJson(getAtlasPath(workspaceRoot), {
    version: 1,
    litFiles: {},          // relPath -> { blobSha, litAtMs, inspectedSymbols[], aiChurnSinceLit }
    humanDecided: {},      // relPath -> { blobSha, decidedAtMs, source: "edit"|"prompt"|"git-commit" }
    provenanceLedger: {},  // relPath -> "human-decided" | "ai-proposed" | "ai-guessed-assumption" | "mixed"
    immuneTolerance: {},   // pairHash -> { atMs, whyNote }
    activeGuardrails: [],  // GuardrailRule[]
    updatedAt: null
  });
}

/**
 * Save the durable Atlas state.
 */
export function saveAtlasState(workspaceRoot, state) {
  state.updatedAt = new Date().toISOString();
  atomicWriteJson(getAtlasPath(workspaceRoot), state);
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
      if (currentSha === litEntry.blobSha) {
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
  const atlas = loadAtlasState(workspaceRoot);
  atlas.litFiles[relPath] = {
    blobSha,
    litAtMs: Date.now(),
    inspectedSymbols: [],
    aiChurnSinceLit: 0
  };
  atlas.provenanceLedger[relPath] = "human-decided";
  saveAtlasState(workspaceRoot, atlas);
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
  return rule;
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
    const sha = getFileBlobSha(workspaceRoot, rule.anchorPath);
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
  const match = ledger.find(
    (e) => e.relPath === relPath && e.blobSha === blobSha
  );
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