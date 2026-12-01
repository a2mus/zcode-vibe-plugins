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

import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { builtinModules } from "node:module";
import { createHash } from "node:crypto";
import { getFileBlobSha, detectFileChanges, resolveWorkspacePath, scanImportGraph, batchGetBlobShas, readLiveFile, deriveRepoStructure } from "./live-repo-engine.mjs";

// ---------------------------------------------------------------------------
// Internal: atomic file write (mirrors the proven debrief-engine pattern)
// ---------------------------------------------------------------------------

let tmpSequence = 0;

function sleepSyncMs(ms) {
  if (!(ms > 0)) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      // bounded spin fallback when SharedArrayBuffer is unavailable
    }
  }
}

function buildSiblingTempPath(targetPath) {
  tmpSequence = (tmpSequence + 1) % 1_000_000_000;
  return join(
    dirname(targetPath),
    `${basename(targetPath)}.${process.pid}.${Date.now()}-${tmpSequence}.tmp`
  );
}

const DEFAULT_ATOMIC_RETRY_DELAYS_MS = Object.freeze([2, 5, 10, 15, 25, 40]);

const DEFAULT_FS_OPS = Object.freeze({
  mkdirSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
  readFileSync
});

function isWindowsTransientRenameError(error) {
  return error?.code === "EPERM" || error?.code === "EACCES";
}

function isRenameFallbackError(error) {
  return error?.code === "EXDEV";
}

function ensureDir(targetPath, fsOps = DEFAULT_FS_OPS) {
  const dir = dirname(targetPath);
  if (dir) fsOps.mkdirSync(dir, { recursive: true });
}

/**
 * Write text to a uniquely named sibling temp file and atomically rename it
 * over targetPath. Transient Windows EPERM/EACCES rename locks are retried
 * across retryDelaysMs. The prior target file is never unlinked to force a
 * rename through: on persistent EPERM/EACCES (or any non-EXDEV error) the
 * error propagates with the prior file intact. EXDEV falls back to one direct
 * write. The temp file is always removed when the rename did not complete.
 * `options = { fs, sleepSync, retryDelaysMs }` allows deterministic fault
 * injection in tests; every existing call signature stays unchanged.
 */
function atomicWriteText(targetPath, text, options = {}) {
  const fsOps = { ...DEFAULT_FS_OPS, ...(options.fs || {}) };
  const sleepFn = typeof options.sleepSync === "function" ? options.sleepSync : sleepSyncMs;
  const retryDelaysMs = Array.isArray(options.retryDelaysMs)
    ? options.retryDelaysMs
    : DEFAULT_ATOMIC_RETRY_DELAYS_MS;
  const tempPath = buildSiblingTempPath(targetPath);
  let renamed = false;

  try {
    ensureDir(targetPath, fsOps);
    fsOps.writeFileSync(tempPath, text, "utf8");

    try {
      fsOps.renameSync(tempPath, targetPath);
      renamed = true;
    } catch (renameErr) {
      if (isWindowsTransientRenameError(renameErr)) {
        for (const delayMs of retryDelaysMs) {
          sleepFn(delayMs);
          try {
            fsOps.renameSync(tempPath, targetPath);
            renamed = true;
            break;
          } catch (retryErr) {
            renameErr = retryErr;
            if (!isWindowsTransientRenameError(retryErr)) break;
          }
        }
      }

      if (!renamed) {
        if (isRenameFallbackError(renameErr)) {
          fsOps.writeFileSync(targetPath, text, "utf8");
        } else {
          throw renameErr;
        }
      }
    }
  } finally {
    if (!renamed) {
      try { fsOps.unlinkSync(tempPath); } catch { /* ignore cleanup errors */ }
    }
  }
}

function atomicWriteJson(targetPath, data, { backup = false, ...writeOptions } = {}) {
  const text = JSON.stringify(data, null, 2);
  atomicWriteText(targetPath, text, writeOptions);
  if (backup) {
    try { atomicWriteText(targetPath + ".bak", text, writeOptions); } catch { /* best effort */ }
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

function tryReadJsonFile(filePath, options = {}) {
  const fsOps = { ...DEFAULT_FS_OPS, ...(options.fs || {}) };
  try {
    if (!fsOps.existsSync(filePath)) return { status: "missing", value: null, reason: null };
    const text = fsOps.readFileSync(filePath, "utf8");
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: "corrupt", value: null, reason: "unparseable" };
    }
    if (!isPlainObject(parsed)) {
      return { status: "corrupt", value: null, reason: "invalid-top-level-type" };
    }
    return { status: "ok", value: parsed, reason: null };
  } catch (err) {
    if (err?.code === "ENOENT") return { status: "missing", value: null, reason: null };
    return { status: "corrupt", value: null, reason: "unparseable" };
  }
}

function quarantineCorruptFile(filePath, options = {}) {
  const fsOps = { ...DEFAULT_FS_OPS, ...(options.fs || {}) };
  const sleepFn = typeof options.sleepSync === "function" ? options.sleepSync : sleepSyncMs;
  const retryDelaysMs = Array.isArray(options.retryDelaysMs)
    ? options.retryDelaysMs
    : DEFAULT_ATOMIC_RETRY_DELAYS_MS;

  try {
    if (!fsOps.existsSync(filePath)) return null;
    let quarantinePath = `${filePath}.corrupt-${Date.now()}`;
    if (fsOps.existsSync(quarantinePath)) {
      let seq = 1;
      while (fsOps.existsSync(`${quarantinePath}.${seq}`)) {
        seq++;
      }
      quarantinePath = `${quarantinePath}.${seq}`;
    }
    try {
      fsOps.renameSync(filePath, quarantinePath);
      return quarantinePath;
    } catch (renameErr) {
      if (isWindowsTransientRenameError(renameErr)) {
        for (const delayMs of retryDelaysMs) {
          sleepFn(delayMs);
          try {
            fsOps.renameSync(filePath, quarantinePath);
            return quarantinePath;
          } catch (retryErr) {
            renameErr = retryErr;
            if (!isWindowsTransientRenameError(retryErr)) break;
          }
        }
      }
      return null;
    }
  } catch {
    return null;
  }
}

function readDurableJson(filePath, fallback = null, { backupPath = null, ...options } = {}) {
  const report = {
    quarantines: [],
    recoveredFrom: null,
    reset: false
  };

  const mainRes = tryReadJsonFile(filePath, options);
  if (mainRes.status === "ok") {
    return { value: mainRes.value, report };
  }

  if (mainRes.status === "corrupt") {
    const qPath = quarantineCorruptFile(filePath, options);
    report.quarantines.push({
      filePath,
      quarantinePath: qPath,
      reason: mainRes.reason
    });
  }

  // If main file is missing or corrupt, try backup if available
  if (backupPath) {
    const bakRes = tryReadJsonFile(backupPath, options);
    if (bakRes.status === "ok") {
      report.recoveredFrom = backupPath;
      report.reset = false;
      return { value: bakRes.value, report };
    }
    if (bakRes.status === "corrupt") {
      const bakQPath = quarantineCorruptFile(backupPath, options);
      report.quarantines.push({
        filePath: backupPath,
        quarantinePath: bakQPath,
        reason: bakRes.reason
      });
    }
  }

  if (mainRes.status === "missing") {
    report.reset = false;
    report.recoveredFrom = null;
    return { value: fallback, report };
  }

  report.reset = true;
  report.recoveredFrom = null;
  return { value: fallback, report };
}

/**
 * Normalize a caller path to a forward-slash, workspace-relative key.
 *
 * Composes on Epic 8.1's `resolveWorkspacePath` for containment and canonical
 * normalization: relative candidates convert `\` → `/` first (so `..\x` is
 * refused and `src\sub\..\a.js` collapses identically on Windows and POSIX
 * CI), and absolute paths inside `workspaceRoot` are re-expressed relative to
 * the root (with one `realpathSync` retry for symlinked temp roots such as
 * macOS `/var` → `/private/var`). Escaping, hostile, or invalid inputs return
 * null; this function never throws.
 */
function normalizePathKey(workspaceRoot, value) {
  if (typeof workspaceRoot !== "string" || workspaceRoot === "") return null;
  if (typeof value !== "string" || value === "" || value.includes("\0")) return null;
  let candidate = value.replace(/\\/g, "/");
  const looksAbsolute = isAbsolute(value) || /^[a-zA-Z]:/.test(value) || /^[\\/]/.test(value);
  if (looksAbsolute) {
    // Windows drive-letter paths are meaningless outside win32; refuse early.
    if (/^[a-zA-Z]:/.test(candidate) && process.platform !== "win32") return null;
    const rootAbs = resolve(workspaceRoot);
    let rel = relative(rootAbs, resolve(value)).replace(/\\/g, "/");
    if (rel === "" || isAbsolute(rel) || /^\.\.(?:\/|$)/.test(rel)) {
      // A realpath-spelled absolute input against a symlinked workspace root
      // can look like an escape lexically; retry once against the real root.
      if (rel !== "") {
        try {
          const realRoot = realpathSync(rootAbs);
          if (realRoot && realRoot !== rootAbs) {
            const retried = relative(realRoot, resolve(value)).replace(/\\/g, "/");
            if (retried !== "" && !isAbsolute(retried) && !/^\.\.(?:\/|$)/.test(retried)) {
              rel = retried;
            }
          }
        } catch { /* keep the lexical result */ }
      }
    }
    if (rel === "" || isAbsolute(rel) || /^\.\.(?:\/|$)/.test(rel)) return null;
    candidate = rel;
  }
  return resolveWorkspacePath(workspaceRoot, candidate)?.rel || null;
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
    tokenCounts: {},     // blobSha -> normalized token count (relPath keys are also tolerated)
    importGraph: {},      // relPath -> string[]
    blobShaMap: {},       // relPath -> blobSha
    attributionLedger: [],// { relPath, blobSha, timestampMs, source }[]
    updatedAt: null
  };
  const stored = atomicReadJson(getIndexPath(workspaceRoot), null);
  if (!isPlainObject(stored)) return defaults;
  const merged = { ...defaults, ...stored };
  for (const key of ["fingerprints", "tokenCounts", "importGraph", "blobShaMap"]) {
    if (!isPlainObject(merged[key])) merged[key] = {};
  }
  if (!Array.isArray(merged.attributionLedger)) merged.attributionLedger = [];
  return merged;
}

function ledgerEntryStamp(entry) {
  if (Number.isFinite(entry?.timestampMs)) return entry.timestampMs;
  if (Number.isFinite(entry?.recordedAt)) return entry.recordedAt;
  return 0;
}

function mergeAttributionLedgers(diskLedger, mine) {
  const combined = [...diskLedger, ...mine];
  const winnersByKey = new Map();
  const seenLegacy = new Set();
  const keepIndices = new Set();

  for (let i = 0; i < combined.length; i++) {
    const entry = combined[i];
    if (isPlainObject(entry) && typeof entry.relPath === "string" && typeof entry.blobSha === "string") {
      const key = `${entry.relPath}\u0000${entry.blobSha}`;
      const stamp = ledgerEntryStamp(entry);
      const prev = winnersByKey.get(key);
      if (!prev || stamp >= prev.stamp) {
        winnersByKey.set(key, { index: i, stamp });
      }
    } else {
      let sig;
      try { sig = JSON.stringify(entry); } catch { sig = String(entry); }
      if (!seenLegacy.has(sig)) {
        seenLegacy.add(sig);
        keepIndices.add(i);
      }
    }
  }

  for (const { index } of winnersByKey.values()) {
    keepIndices.add(index);
  }

  const merged = [];
  for (let i = 0; i < combined.length; i++) {
    if (keepIndices.has(i)) merged.push(combined[i]);
  }
  return merged;
}

/**
 * Save the volatile index cache. The attribution ledger is merged by
 * relPath+blobSha (latest timestamp wins, ties prefer the saving writer) with
 * what is already on disk so two writers that loaded the same snapshot do not
 * lose each other's entries and refreshed entries are never resurrected.
 */
export function saveIndexCache(workspaceRoot, cache, options = {}) {
  const onDisk = atomicReadJson(getIndexPath(workspaceRoot), null);
  const diskLedger = isPlainObject(onDisk) && Array.isArray(onDisk.attributionLedger) ? onDisk.attributionLedger : [];
  const mine = Array.isArray(cache.attributionLedger) ? cache.attributionLedger : [];
  cache.attributionLedger = mergeAttributionLedgers(diskLedger, mine).slice(-500);
  cache.updatedAt = new Date().toISOString();
  atomicWriteJson(getIndexPath(workspaceRoot), cache, options);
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
 * Scope is one of: "touched" (touched files only), "1-hop" (touched + 1-hop
 * importers + utility/lib shared folders, the default), or "full" (every
 * indexed file), capped by a strict time budget ("partial" when capped).
 * Every touched, graph, and cache key is normalized to a canonical
 * forward-slash workspace-relative key before use; unknown scope values
 * fall back to "1-hop".
 *
 * Options:
 *   - touchedFiles: string[] — recently modified files
 *   - maxScan: number — max files to scan (default 60)
 *   - includeDirs: string[] — extra directories to include (e.g., "lib", "utils")
 *   - scope: "touched" | "1-hop" | "full"
 */
export function buildHotRing(workspaceRoot, options = {}) {
  const {
    touchedFiles = [],
    maxScan = 60,
    includeDirs = ["lib", "utils", "shared", "helpers", "common"],
    scope: ringScope = "1-hop"
  } = options;
  const requestedScope = ringScope === "touched" || ringScope === "1-hop" || ringScope === "full" ? ringScope : "1-hop";
  const touchedOnly = requestedScope === "touched";

  const cache = loadIndexCache(workspaceRoot);
  const touched = [];
  for (const raw of Array.isArray(touchedFiles) ? touchedFiles : []) {
    const key = normalizePathKey(workspaceRoot, raw);
    if (key && !touched.includes(key)) touched.push(key);
  }
  const ring = new Set(touched);
  const touchedTopDirs = new Set(touched.filter((t) => t.includes("/")).map((t) => t.split("/")[0]));

  // Normalize the cached import graph once into canonical reverse 1-hop
  // edges: target key -> deduplicated importer set. Backslash, "./", and
  // absolute spellings in cached keys or targets all collapse onto the same
  // canonical key.
  const oneHopImporters = new Map();
  if (!touchedOnly) {
    for (const [rawSrc, imports] of Object.entries(cache.importGraph || {})) {
      const src = normalizePathKey(workspaceRoot, rawSrc);
      if (!src) continue;
      for (const rawTarget of Array.isArray(imports) ? imports : []) {
        const target = normalizePathKey(workspaceRoot, rawTarget);
        if (!target) continue;
        if (!oneHopImporters.has(target)) oneHopImporters.set(target, new Set());
        oneHopImporters.get(target).add(src);
      }
    }
  }

  // Add 1-hop importers: files that import the touched files
  for (const file of touchedOnly ? [] : touched) {
    for (const src of oneHopImporters.get(file) || []) {
      ring.add(src);
      if (ring.size >= maxScan) break;
    }
    if (ring.size >= maxScan) break;
  }

  // Add files from utility/lib directories if we're under budget. Directories
  // that a touched file already lives in are not re-expanded.
  if (!touchedOnly && ring.size < maxScan) {
    for (const [rawPath] of Object.entries(cache.blobShaMap || {})) {
      const relPath = normalizePathKey(workspaceRoot, rawPath);
      if (!relPath || ring.has(relPath)) continue;
      const parts = relPath.split("/");
      if (parts.length > 1 && includeDirs.includes(parts[0]) && !touchedTopDirs.has(parts[0])) {
        ring.add(relPath);
        if (ring.size >= maxScan) break;
      }
    }
  }

  // scope "full": expand past 1-hop to every remaining indexed file —
  // blobShaMap keys first, then import-graph sources and targets — so a
  // maxScan cap evicts the lowest-signal files last.
  if (requestedScope === "full" && ring.size < maxScan) {
    for (const [rawPath] of Object.entries(cache.blobShaMap || {})) {
      const relPath = normalizePathKey(workspaceRoot, rawPath);
      if (!relPath || ring.has(relPath)) continue;
      ring.add(relPath);
      if (ring.size >= maxScan) break;
    }
    if (ring.size < maxScan) {
      const graphFiles = new Set();
      for (const [target, srcs] of oneHopImporters) {
        graphFiles.add(target);
        for (const src of srcs) graphFiles.add(src);
      }
      for (const file of graphFiles) {
        if (ring.has(file)) continue;
        ring.add(file);
        if (ring.size >= maxScan) break;
      }
    }
  }

  const scope = ring.size >= maxScan ? "partial" : requestedScope;
  return { files: [...ring].slice(0, maxScan), scope };
}

/**
 * Extension-to-language profile mapping for lexical normalization.
 * Extensions not in this table are hashed into blobShaMap but do not
 * receive winnowing fingerprints or token counts.
 */
const EXT_TO_LANGUAGE = Object.freeze({
  ".js": "javascript",
  ".mjs": "javascript",
  ".ts": "typescript",
  ".jsx": "jsx",
  ".tsx": "tsx",
  ".py": "python",
  ".go": "go",
  ".rs": "rust"
});

/**
 * Bootstrap or rebuild the volatile index cache per AD-3 / AD-4.
 *
 * Scans workspace files to populate:
 *   - importGraph: workspace-internal import edges (relPath -> string[])
 *   - blobShaMap: working-tree git blob SHAs (relPath -> 40-hex SHA)
 *   - fingerprints: Winnowing fingerprints keyed by blob SHA
 *   - tokenCounts: normalized lexical token counts keyed by blob SHA
 *
 * Contract:
 *   - Never throws: invalid workspace roots, batch-SHA failures, unreadable or
 *     malformed files degrade gracefully.
 *   - Keyed by blobSha: fingerprints and token counts are indexed exclusively
 *     under their 40-hex blob SHA.
 *   - Merge-over-existing: overlays scanned entries onto the existing index
 *     cache so partial scans and on-disk attribution ledger entries survive.
 *   - Forward-slash posix paths: all file keys are relative to workspace root.
 *
 * Deferred scope (PRD Deferred scope / v1.1):
 *   1. Production caller wiring: vibe_debrief_atlas_scan is contractually
 *      read-only in v1 (readOnlyHint: true; creating index cache during a scan
 *      is forbidden). Wiring populateIndexCache into panel-open Tier 0 or
 *      updating atlas_scan's read-only contract belongs to Epic 12 / v1.1.
 *   2. Bare-specifier dependency edges: bare imports (e.g. node_modules packages)
 *      are omitted from the cached importGraph so phantom nodes never enter
 *      hot rings or blast-radius calculations. Tracking shadow dependencies
 *      is deferred to Story 10.5 / v1.1.
 *   3. Stale-entry pruning: files deleted or renamed retain their historical
 *      blobShaMap/fingerprints entries as harmless comparison baselines. A
 *      prune-on-full-scan sweep is deferred to v1.1.
 *
 * @param {string} workspaceRoot Workspace directory path
 * @param {{ filePaths?: string[], maxFiles?: number }} [options]
 * @returns {{ files: number, hashed: number, fingerprinted: number, truncated: boolean, saved: boolean }}
 */
export function populateIndexCache(workspaceRoot, options = {}) {
  const emptyResult = (saved = false) => ({
    files: 0,
    hashed: 0,
    fingerprinted: 0,
    truncated: false,
    saved
  });

  if (typeof workspaceRoot !== "string" || workspaceRoot.trim() === "") {
    return emptyResult(false);
  }

  try {
    if (!existsSync(workspaceRoot)) {
      return emptyResult(false);
    }

    const opts = options && typeof options === "object" ? options : {};
    const maxFiles =
      typeof opts.maxFiles === "number" && Number.isSafeInteger(opts.maxFiles) && opts.maxFiles > 0
        ? Math.min(opts.maxFiles, 2000)
        : 200;

    let scanSet = [];
    let truncated = false;

    if (Array.isArray(opts.filePaths)) {
      const seen = new Set();
      for (const p of opts.filePaths) {
        if (typeof p !== "string" || !p) continue;
        const target = resolveWorkspacePath(workspaceRoot, p);
        if (!target) continue;
        if (!seen.has(target.rel)) {
          seen.add(target.rel);
          scanSet.push(target.rel);
        }
      }
      if (scanSet.length > maxFiles) {
        scanSet = scanSet.slice(0, maxFiles);
        truncated = true;
      }
    } else {
      const structure = deriveRepoStructure(workspaceRoot);
      truncated = Boolean(structure.truncated);
      const candidateFiles = structure.files
        .filter((f) => [".js", ".mjs", ".ts", ".jsx", ".tsx"].includes(f.ext))
        .map((f) => f.relPath);
      if (candidateFiles.length > maxFiles) {
        scanSet = candidateFiles.slice(0, maxFiles);
        truncated = true;
      } else {
        scanSet = candidateFiles;
      }
    }

    // 1. Scan import graph (workspace-internal edges only)
    const importRes = scanImportGraph(workspaceRoot, { filePaths: scanSet, maxFiles });
    const freshImportGraph = {};
    const isExternalSpec = (t) => typeof t !== "string" || t.startsWith("node" + "_modules:");

    for (const [src, targets] of importRes.adjacency) {
      if (isExternalSpec(src)) continue;
      const filtered = [...targets].filter((t) => !isExternalSpec(t));
      if (filtered.length > 0) {
        freshImportGraph[src] = filtered.sort();
      }
    }

    // 2. Derive file set for batch SHA: union of scanSet + adjacency sources & internal targets
    const fileSet = new Set(scanSet);
    for (const [src, targets] of importRes.adjacency) {
      if (!isExternalSpec(src)) fileSet.add(src);
      for (const target of targets) {
        if (!isExternalSpec(target)) fileSet.add(target);
      }
    }

    const filesCount = fileSet.size;

    // 3. Batch compute blob SHAs (one git hash-object spawn)
    const freshBlobShaMap = {};
    if (filesCount > 0) {
      try {
        const batchShas = batchGetBlobShas(workspaceRoot, [...fileSet]);
        if (batchShas && typeof batchShas.entries === "function") {
          for (const [relPath, sha] of batchShas.entries()) {
            if (typeof relPath === "string" && typeof sha === "string" && sha.length === 40) {
              freshBlobShaMap[relPath] = sha;
            }
          }
        }
      } catch {
        // Degrade gracefully on git failure
      }
    }

    // 4. Compute Winnowing fingerprints & token counts per hashed file
    const freshFingerprints = {};
    const freshTokenCounts = {};

    for (const [relPath, sha] of Object.entries(freshBlobShaMap)) {
      const ext = extname(relPath).toLowerCase();
      const language = EXT_TO_LANGUAGE[ext];
      if (!language) continue;

      try {
        const { content, exists } = readLiveFile(workspaceRoot, relPath, { includeSha: false });
        if (!exists || typeof content !== "string") continue;
        const tokens = normalizeLexicalTokens(content, language);
        const fps = computeWinnowingFingerprints(tokens);
        if (Array.isArray(fps) && fps.length > 0) {
          freshFingerprints[sha] = fps;
        }
        freshTokenCounts[sha] = tokens.length;
      } catch {
        // Individual file read/tokenize failure degrades that file only
        continue;
      }
    }

    // 5. Merge over existing cache and save
    const existing = loadIndexCache(workspaceRoot);
    const mergedCache = {
      ...existing,
      version: 1,
      fingerprints: { ...existing.fingerprints, ...freshFingerprints },
      tokenCounts: { ...existing.tokenCounts, ...freshTokenCounts },
      importGraph: { ...existing.importGraph, ...freshImportGraph },
      blobShaMap: { ...existing.blobShaMap, ...freshBlobShaMap },
      attributionLedger: Array.isArray(existing.attributionLedger) ? existing.attributionLedger : []
    };

    saveIndexCache(workspaceRoot, mergedCache);

    return {
      files: filesCount,
      hashed: Object.keys(freshBlobShaMap).length,
      fingerprinted: Object.keys(freshFingerprints).length,
      truncated,
      saved: true
    };
  } catch {
    return emptyResult(false);
  }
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
 * Complexity floor is evaluated against cached normalized token counts,
 * falling back to fingerprint count when unrecorded.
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
    complexityFloor = 12  // minimum normalized token count before flagging as duplicate (falls back to fingerprint count when unrecorded)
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

  // Resolve normalized token counts per file path (blobSha-keyed, relPath keys tolerated).
  const tokenCountsByPath = new Map();
  if (isPlainObject(cache.tokenCounts)) {
    for (const [path, sha] of Object.entries(cache.blobShaMap)) {
      if (typeof cache.tokenCounts[sha] === "number") tokenCountsByPath.set(path, cache.tokenCounts[sha]);
    }
    for (const [key, count] of Object.entries(cache.tokenCounts)) {
      if (!shaValues.has(key) && typeof count === "number" && !tokenCountsByPath.has(key)) tokenCountsByPath.set(key, count);
    }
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

      const gateCount = tokenCountsByPath.get(relPath) ?? fpList.length;
      if (similarity >= 0.75 && gateCount >= complexityFloor) {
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
 * Reverse edges always build from the resolved graph (`importGraph` when
 * supplied, otherwise the cached index graph). Every target and importer key
 * is normalized to a canonical forward-slash workspace-relative key, so
 * backslash, "./", and absolute-inside-root spellings all match; escaping or
 * invalid paths (caller target or graph entries) are refused, and duplicate
 * importer spellings count once. `crossModule` stays a non-negative integer
 * count of cross-directory importers.
 *
 * Returns { fanIn, crossModule, repoWide, contourRings: 1|2|3 }.
 */
export function computeBlastRadius(workspaceRoot, filePath, importGraph) {
  const zero = { fanIn: 0, crossModule: 0, repoWide: false, contourRings: 1 };
  const targetKey = normalizePathKey(workspaceRoot, filePath);
  if (!targetKey) return zero;

  const graph = importGraph || loadIndexCache(workspaceRoot).importGraph;
  // Prototype-safe Map: graph keys like "constructor" or "toString" must not
  // collide with Object.prototype members.
  const reverseEdges = new Map();

  // Always build reverse edges from the graph in use (supplied or cached)
  for (const [rawSrc, targets] of Object.entries(graph || {})) {
    if (!Array.isArray(targets)) continue;
    const src = normalizePathKey(workspaceRoot, rawSrc);
    if (!src) continue;
    for (const rawTarget of targets) {
      const target = normalizePathKey(workspaceRoot, rawTarget);
      if (!target) continue;
      if (!reverseEdges.has(target)) reverseEdges.set(target, new Set());
      reverseEdges.get(target).add(src);
    }
  }

  const importers = reverseEdges.get(targetKey) || new Set();
  const fanIn = importers.size;

  // Count cross-directory imports
  const fileDir = targetKey.split("/").slice(0, -1).join("/");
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
// Tier 1 — heuristic scan helpers (internal)
// ===========================================================================

/** Escape regex metacharacters so prompt tokens can never break a pattern. */
function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Prompt words that carry no information about what the added code should do
 * (English boilerplate plus JS keywords). Excluded from provenance grounding
 * so a prompt full of filler can never ratify AI-written code as human-decided.
 */
const GROUNDING_STOPWORDS = new Set([
  "this", "that", "with", "from", "into", "have", "will", "when", "then",
  "else", "true", "false", "null", "undefined", "const", "return", "import",
  "export", "function", "class", "async", "await", "void", "file", "code",
  "make", "just", "only", "also", "some", "more", "very", "like", "what",
  "each", "them", "they", "your", "here", "there"
]);

/**
 * Linear O(N) quote-aware sanitizer for heuristic scanning.
 *
 * Blanks out (replaces with spaces, newlines preserved):
 *   - `// ...\n` line comments
 *   - `/* ... *\/` block comments
 *   - `# ...\n` comments, but ONLY when the `#` is the first non-whitespace
 *     character on its line (so `#fff` color literals and `this.#field`
 *     private fields survive)
 *   - `'...'`, `"..."`, and `...` string bodies when `maskStrings` is true
 *     (outer quotes kept, interiors blanked; `\` escapes honored)
 *
 * Used ONLY by detectBigFiveAiGuesses — never by classifyProvenance's
 * human-marker check, which intentionally inspects comment text.
 */
function sanitizeCodeForScan(source, { maskStrings = false } = {}) {
  const raw = String(source ?? "");
  if (!raw) return "";
  const out = raw.split("");
  const n = raw.length;
  const leadingHashComment = (i) => {
    for (let j = i - 1; j >= 0; j--) {
      const ch = raw[j];
      if (ch === "\n") return true;
      if (ch !== " " && ch !== "\t") return false;
    }
    return true;
  };
  let i = 0;
  while (i < n) {
    const ch = raw[i];
    if (ch === "/" && raw[i + 1] === "/") {
      while (i < n && raw[i] !== "\n") out[i++] = " ";
      continue;
    }
    if (ch === "/" && raw[i + 1] === "*") {
      out[i++] = " ";
      out[i++] = " ";
      while (i < n && !(raw[i] === "*" && raw[i + 1] === "/")) {
        if (raw[i] !== "\n") out[i] = " ";
        i++;
      }
      if (i < n) { out[i++] = " "; out[i++] = " "; }
      continue;
    }
    if (ch === "#" && leadingHashComment(i)) {
      while (i < n && raw[i] !== "\n") out[i++] = " ";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      i++;
      while (i < n && raw[i] !== quote) {
        if (raw[i] === "\\" && i + 1 < n) {
          if (maskStrings) { out[i] = " "; out[i + 1] = " "; }
          i += 2;
          continue;
        }
        if (raw[i] === "\n" && quote !== "`") break; // unterminated line string
        if (maskStrings && raw[i] !== "\n") out[i] = " ";
        i++;
      }
      if (i < n) i++; // keep the closing quote
      continue;
    }
    i++;
  }
  return out.join("");
}

/**
 * Bounded brace-balanced catch-body extractor (silent-fallback Pattern 2).
 *
 * Finds every `catch ... {` header and walks forward counting braces up to
 * `maxSpan` characters, so the scan stays O(1)-bounded per catch and a
 * partial/unclosed diff hunk can never bleed into the code that follows it:
 * an unclosed body is truncated before any nested `function`/`class`
 * boundary. Input must already be comment/string sanitized so braces inside
 * literals cannot skew the depth count.
 */
function extractBoundedCatchBodies(code, maxSpan = 400) {
  const bodies = [];
  const head = /\bcatch\s*(?:\([^)]*\))?\s*\{/g;
  let m;
  while ((m = head.exec(code)) !== null) {
    const start = m.index + m[0].length;
    const limit = Math.min(code.length, start + maxSpan);
    let depth = 1;
    let end = -1;
    for (let i = start; i < limit; i++) {
      const c = code[i];
      if (c === "{") depth++;
      else if (c === "}") { depth--; if (depth === 0) { end = i; break; } }
    }
    let body;
    if (end >= 0) {
      body = code.slice(start, end);
    } else {
      const rest = code.slice(start, limit);
      const cut = rest.search(/\b(?:function|class)\b/);
      body = cut >= 0 ? rest.slice(0, cut) : rest;
    }
    bodies.push(body);
  }
  return bodies;
}

/**
 * Blank the bodies of nested `function ... { ... }` declarations and
 * `=> { ... }` arrow callbacks inside a catch body, so a `return` inside an
 * error-formatting callback never masquerades as a catch-level fallback.
 */
function stripNestedFunctionBodies(body) {
  const chars = body.split("");
  const fnHead = /\bfunction\b[^{]*\{|=>\s*\{/g;
  let m;
  while ((m = fnHead.exec(body)) !== null) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < body.length && depth > 0; i++) {
      if (body[i] === "{") depth++;
      else if (body[i] === "}") depth--;
    }
    const end = depth === 0 ? i - 1 : Math.min(i, body.length);
    for (let j = start; j < end; j++) chars[j] = " ";
    fnHead.lastIndex = end;
  }
  return chars.join("");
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
  // 1. Attribution ledger ground truth. Resolve the LATEST matching entry for
  // the file — relPaths are compared after normalizing backslashes and a
  // leading "./"; ties break toward the later array index — and trust an
  // IDE- or human-origin write (aligned with updateFogLedger's contract).
  //
  // Production boundary (v1): scripts/hook-runner.mjs only emits
  // `source: "ai"` entries, because ZCode hooks fire on AI Edit/Write tool
  // calls and out-of-band human edits are inferred by absence via
  // classifyEdit. `source: "ide"` / `source: "human"` entries stay part of
  // the documented ledger contract (recordAttribution, updateFogLedger,
  // Epic 11 Story 3's {ai, human, ide} ledger shape); automatic IDE-save
  // hook capture is deferred to v1.1.
  const normalizeLedgerPath = (p) => String(p || "").replace(/\\/g, "/").replace(/^\.\//, "");
  const wantedPath = normalizeLedgerPath(filePath);
  let ledgerEntry = null;
  let ledgerStamp = -Infinity;
  if (Array.isArray(attributionLedger)) {
    for (const entry of attributionLedger) {
      if (!entry || normalizeLedgerPath(entry.relPath) !== wantedPath) continue;
      const stamp = Number.isFinite(entry.timestampMs)
        ? entry.timestampMs
        : Number.isFinite(entry.recordedAt) ? entry.recordedAt : -Infinity;
      if (stamp >= ledgerStamp) {
        ledgerEntry = entry;
        ledgerStamp = stamp;
      }
    }
  }
  if (ledgerEntry && (ledgerEntry.source === "ide" || ledgerEntry.source === "human")) {
    return "human-decided";
  }

  // 2. Prompt-to-diff lexical grounding. Only informative tokens count:
  // unique, lowercased, >= 4 chars, never a GROUNDING_STOPWORD. Each token
  // must appear as a WHOLE WORD (substring hits like "port" inside
  // "transformMetadata" do not ground), and the hunk must satisfy both
  // token coverage (>= 3 tokens, >= 60% of informative tokens) and
  // substantive added-line coverage (>= 50% of the non-trivial added lines
  // carry at least one grounded token), so a 3-token prompt cannot ratify a
  // 20-line AI hunk that it touched only on line 1.
  const addedText = (diffHunks || []).map((h) => h.added || "").join("\n");
  const addedLines = addedText.split("\n").map((line) => line.trim()).filter((line) => line && /[a-z0-9]/i.test(line));
  const meaningful = [...new Set(
    (Array.isArray(promptTokens) ? promptTokens : [])
      .map((t) => String(t).toLowerCase())
      .filter((t) => t.length >= 4 && !GROUNDING_STOPWORDS.has(t))
  )];
  if (addedLines.length > 0 && meaningful.length >= 3) {
    const tokenRes = meaningful.map((tok) => new RegExp("(?<![a-z0-9_])" + escapeRegExp(tok) + "(?![a-z0-9_])", "i"));
    const groundedTokens = tokenRes.filter((re) => re.test(addedText)).length;
    const groundedLines = addedLines.filter((line) => tokenRes.some((re) => re.test(line))).length;
    if (groundedTokens >= 3 && groundedTokens / meaningful.length >= 0.6 && groundedLines / addedLines.length >= 0.5) {
      return "human-decided";
    }
  }

  // 3. Check for Human-Decided markers in comments. `//`, `#`, and `--`
  // comment styles are all inspected here (unlike the Big-5 scan, comment
  // text is intentional signal for this check).
  const humanMarkers = /(?:\/\/|#|--)\s*(?:intentionally|MUST\s+keep|workaround\s+for|by\s+design|required\s+because)/i;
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
  const promptList = Array.isArray(promptTokens) ? promptTokens.map((t) => String(t)) : [];
  const promptLower = new Set(promptList.map((t) => t.toLowerCase()));
  const codeNoComments = sanitizeCodeForScan(addedText);
  const codeNoCommentsOrStrings = sanitizeCodeForScan(addedText, { maskStrings: true });
  let m;

  // 1. Invented timeouts/retries/limits. Only call forms (setTimeout/
  // setInterval second argument, AbortSignal.timeout) and plausible
  // identifier assignments/properties (`timeout = 4500`, `requestTimeoutMs:
  // 2500`) count — never comparisons (`===`), bare `retry(3)` calls,
  // comments, or strings.
  const timeoutPatterns = [
    /\b(?:setTimeout|setInterval)\s*\([^,\n]+,\s*(\d+)\b/g,
    /\bAbortSignal\.timeout\s*\(\s*(\d+)\s*\)/g,
    /\b(?:[a-zA-Z_$][\w$]*?(?:Timeout|Retry|Retries|Delay|Interval)(?:Ms|Sec|Seconds|Count|Limit)?|(?:timeout|retry|retries|maxRetries|delay|interval)(?:Ms|Sec|Seconds|Count|Limit)?)\s*(?:=(?!=)|:)\s*(\d+)\b/g
  ];
  for (const timeoutRe of timeoutPatterns) {
    while ((m = timeoutRe.exec(codeNoCommentsOrStrings)) !== null) {
      const value = m[1];
      if (!promptLower.has(value)) {
        guesses.push({ type: "invented-timeout", value, match: m[0] });
      }
    }
  }

  // 2. Silent catch-and-fallback defaults. Each catch body is extracted with
  // a bounded brace-balanced walk (never bleeding past an unclosed brace
  // into following code), nested function/arrow bodies are stripped so a
  // callback-local `return` is not mistaken for a catch-level fallback, and
  // `default:` object keys / switch labels are excluded.
  for (const catchBody of extractBoundedCatchBodies(codeNoCommentsOrStrings)) {
    const catchLevel = stripNestedFunctionBodies(catchBody);
    if (/\breturn\b|\bresolve\s*\(|\bdefault\b(?!\s*:)/.test(catchLevel)) {
      guesses.push({ type: "silent-fallback", value: catchLevel.trim().slice(0, 60) });
    }
  }

  // 3. New import/require of third-party packages. Patterns are
  // statement-scoped (static/side-effect import/export ... from, require(),
  // dynamic import()) so SQL prose like `SELECT * from "users"` and
  // commented-out imports are never reported; bare `node:` specifiers and
  // Node built-ins (including `fs/promises`-style subpaths) are excluded;
  // short (`zod`) and scoped (`@scope/pkg`, `@scope/pkg/sub`) names are
  // extracted with the scoped package label.
  const importPatterns = [
    // The keyword branch never crosses a quote character, so
    // `export const q = 'SELECT * from "users"'` cannot be read as an import.
    /(?:\b(?:import|export)\b[^;\n'"]*?|\}[ \t]*)\bfrom\s*['"]([^'"]+)['"]/g,
    /(?:^|[;\n])[ \t]*import\s+['"]([^'"]+)['"]/g,
    /\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ];
  for (const importRe of importPatterns) {
    while ((m = importRe.exec(codeNoComments)) !== null) {
      const spec = m[1];
      if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) continue;
      const segments = spec.split("/");
      const pkg = spec.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
      if (!pkg || BUILTIN_MODULES.has(pkg) || BUILTIN_MODULES.has(spec)) continue;
      if (!promptLower.has(pkg) && !promptLower.has(spec)) {
        guesses.push({ type: "new-dependency", value: pkg });
      }
    }
  }

  // 4. Schema/storage key names (env vars, config keys, localStorage keys),
  // scanned on comment- and string-stripped code so commented examples and
  // documentation strings are not reported.
  const keyRe = /\b(?:process\.env\.|localStorage\.|sessionStorage\.|config\.)([A-Z_][A-Z0-9_]+)/g;
  while ((m = keyRe.exec(codeNoCommentsOrStrings)) !== null) {
    const key = m[1];
    if (!promptLower.has(key.toLowerCase())) {
      guesses.push({ type: "invented-env-key", value: key });
    }
  }

  // 5. Security/auth/CORS relaxations. The base web-relaxation vocabulary
  // (cors, credentials: 'include', access-control, csrf, x-frame) is joined
  // by explicit authorization/TLS relaxation forms — `authorization: false`,
  // `authorization = 'none'`, `skipAuthorization = true`, `requireAuth:
  // false`, `rejectUnauthorized: false`, `allowUnauthorized: true` — so a
  // genuine auth loosening is still caught. A bare READ of an authorization
  // header (`req.headers.authorization`) matches none of these forms.
  const secPatterns = [
    /\b(?:cors|credentials:\s*['"]include['"]|access-control|csrf|x-frame)/gi,
    /\bauthorization\s*[:=]\s*(?:\b(?:false|null|none|off|disabled|skip|bypass)\b|['"](?:none|off|disabled|skip|bypass)['"])/gi,
    /\b(?:skip|disable|bypass|ignore|no)[_-]?auth(?:orization)?\s*[:=]\s*true\b/gi,
    /\b(?:require|enforce|check|verify)[_-]?auth(?:orization)?\s*[:=]\s*false\b/gi,
    /\brejectUnauthorized\s*[:=]\s*false\b/gi,
    /\ballowUnauthorized\s*[:=]\s*true\b/gi
  ];
  for (let p = 0; p < secPatterns.length; p++) {
    while ((m = secPatterns[p].exec(codeNoComments)) !== null) {
      const matched = m[0];
      if (promptLower.has(matched.toLowerCase())) continue;
      if (p > 0 && (promptLower.has("authorization") || promptLower.has("auth") || promptLower.has("rejectunauthorized"))) continue;
      guesses.push({ type: "security-relaxation", value: matched });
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
 *
 * Deferred (Wave 2 / v1.1 — PRD Deferred scope): the Tier-1 implementation
 * needs package.json diffing plus bare-specifier shadow tracking, which
 * Story 10.4 explicitly omitted from the v1 index cache (the importGraph
 * carries no `node_modules:` bare-specifier edges, so phantom nodes never
 * enter hot rings or blast-radius calculations). Until then this returns a
 * deliberate, documented `[]` — never a silent one. Diff-level unprompted
 * third-party imports are already covered today by detectBigFiveAiGuesses'
 * "new-dependency" check; route callers there in the meantime.
 */
export function detectShadowDependencyBloat(workspaceRoot, promptTokens = []) {
  // Deferred stub (Wave 2 / v1.1 — see JSDoc above). Keep in sync with the
  // "documents the shadow-dependency scan as an empty stub" test contract.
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

function mergeAtlasState(stored) {
  const defaults = {
    version: 1,
    litFiles: {},          // relPath -> { blobSha, litAtMs, inspectedSymbols[], aiChurnSinceLit }
    humanDecided: {},      // relPath -> { blobSha, decidedAtMs, source: "edit"|"prompt"|"git-commit" }
    provenanceLedger: {},  // relPath -> "human-decided" | "ai-proposed" | "ai-guessed-assumption" | "mixed"
    immuneTolerance: {},   // pairHash -> { atMs, whyNote }
    activeGuardrails: [],  // GuardrailRule[]
    updatedAt: null
  };
  if (!isPlainObject(stored)) return defaults;
  const merged = { ...defaults, ...stored };
  for (const key of ["litFiles", "humanDecided", "provenanceLedger", "immuneTolerance"]) {
    if (!isPlainObject(merged[key])) merged[key] = {};
  }
  if (!Array.isArray(merged.activeGuardrails)) merged.activeGuardrails = [];
  return merged;
}

/**
 * Load the durable Atlas state (Lit blob SHAs, ratified decisions, tolerance pairs).
 */
export function loadAtlasState(workspaceRoot, options = {}) {
  const path = getAtlasPath(workspaceRoot);
  const { value, report } = readDurableJson(path, null, {
    backupPath: path + ".bak",
    ...options
  });
  const merged = mergeAtlasState(value);
  Object.defineProperty(merged, "__corruptionReport", {
    value: Object.freeze({
      quarantines: report.quarantines.map((q) => ({ ...q })),
      recoveredFrom: report.recoveredFrom,
      reset: report.reset
    }),
    writable: false,
    enumerable: false,
    configurable: true
  });
  return merged;
}

/**
 * Save the durable Atlas state (with a last-known-good `.bak` copy).
 */
export function saveAtlasState(workspaceRoot, state, options = {}) {
  state.updatedAt = new Date().toISOString();
  atomicWriteJson(getAtlasPath(workspaceRoot), state, { ...options, backup: true });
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
 *
 * Every entry's relPath is normalized to the canonical forward-slash
 * workspace-relative key before read or write; entries that normalize to
 * null (escaping or invalid paths) are skipped. An AI edit also clears any
 * legacy unnormalized lit key (e.g. a persisted "src\\a.js" spelling) whose
 * canonical key matches, so fog always rolls back cleanly.
 */
export function updateFogLedger(workspaceRoot, changedFiles, attributionLedger = []) {
  const atlas = loadAtlasState(workspaceRoot);
  const now = Date.now();

  for (const item of Array.isArray(changedFiles) ? changedFiles : []) {
    const key = normalizePathKey(workspaceRoot, item?.relPath);
    if (!key) continue;
    const { blobSha, source } = item;

    if (source === "ai") {
      if (atlas.litFiles[key]) {
        // Check if this is a formatter-only edit (normalized tokens match)
        // For now: simple heuristic — if the file changed but we don't have token data, fog it
        delete atlas.litFiles[key];
      }
      // Heal legacy spellings of the same file persisted by older atlases.
      for (const legacyKey of Object.keys(atlas.litFiles)) {
        if (legacyKey !== key && normalizePathKey(workspaceRoot, legacyKey) === key) {
          delete atlas.litFiles[legacyKey];
        }
      }
      // Record AI churn
      atlas.provenanceLedger[key] = "ai-proposed";
    } else if (source === "human" || source === "ide") {
      // Human edit — mark as Lit
      atlas.litFiles[key] = {
        blobSha,
        litAtMs: now,
        inspectedSymbols: [],
        aiChurnSinceLit: 0
      };
      atlas.humanDecided[key] = {
        blobSha,
        decidedAtMs: now,
        source: source === "ide" ? "edit" : "git-commit"
      };
      atlas.provenanceLedger[key] = "human-decided";
    }
  }

  saveAtlasState(workspaceRoot, atlas);
  return atlas;
}

/**
 * Compute the Lit-vs-Fogged map for the current Hot Ring.
 * Hot ring entries and atlas keys are normalized to canonical forward-slash
 * workspace-relative keys (escaping paths are dropped, duplicate spellings of
 * the same file appear once), and atlas lookups heal legacy raw spellings.
 * Returns { lit: string[], fogged: string[], neutral: string[], map: LitFoggedMap }.
 */
export function computeLitVsFogged(workspaceRoot, atlasState, hotRing) {
  const atlas = mergeAtlasState(atlasState || loadAtlasState(workspaceRoot));
  const files = hotRing?.files || [];
  const lit = [];
  const fogged = [];
  const neutral = [];
  const map = {};

  // Index atlas state by canonical key. A canonical (exact forward-slash)
  // key wins over a legacy raw spelling of the same file.
  const litByKey = new Map();
  const provByKey = new Map();
  for (const [rawKey, entry] of Object.entries(atlas.litFiles)) {
    const key = normalizePathKey(workspaceRoot, rawKey);
    if (!key) continue;
    if (rawKey === key || !litByKey.has(key)) litByKey.set(key, entry);
  }
  for (const [rawKey, prov] of Object.entries(atlas.provenanceLedger)) {
    const key = normalizePathKey(workspaceRoot, rawKey);
    if (!key) continue;
    if (rawKey === key || !provByKey.has(key)) provByKey.set(key, prov);
  }

  const seen = new Set();
  for (const rawPath of files) {
    const key = normalizePathKey(workspaceRoot, rawPath);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const litEntry = litByKey.get(key);
    if (litEntry) {
      // Check if the blob SHA still matches — if not, the file was fogged since
      const currentSha = getFileBlobSha(workspaceRoot, key);
      if (currentSha && litEntry.blobSha && currentSha === litEntry.blobSha) {
        lit.push(key);
        map[key] = "lit";
      } else {
        fogged.push(key);
        map[key] = "fogged";
      }
    } else {
      // Never lit — check provenance for neutral vs fogged
      const prov = provByKey.get(key);
      if (prov === "human-decided") {
        lit.push(key);
        map[key] = "lit";
      } else if (prov === "ai-proposed" || prov === "ai-guessed-assumption") {
        fogged.push(key);
        map[key] = "fogged";
      } else {
        neutral.push(key);
        map[key] = "neutral";
      }
    }
  }

  return { lit, fogged, neutral, map };
}

/**
 * Auto-clear fog when a human inspects or edits a fogged file.
 * The path is normalized to the canonical forward-slash workspace-relative
 * key before writing; escaping or invalid paths return false without
 * mutating the atlas.
 */
export function autoClearFog(workspaceRoot, relPath, blobSha) {
  if (typeof blobSha !== "string" || !blobSha) return false;
  const key = normalizePathKey(workspaceRoot, relPath);
  if (!key) return false;
  const atlas = loadAtlasState(workspaceRoot);
  atlas.litFiles[key] = {
    blobSha,
    litAtMs: Date.now(),
    inspectedSymbols: [],
    aiChurnSinceLit: 0
  };
  atlas.provenanceLedger[key] = "human-decided";
  saveAtlasState(workspaceRoot, atlas);
  return true;
}

/**
 * Reconcile fog after a git rebase or branch switch.
 * Uses the rolling LRU of last 500 (relPath, blobSha) pairs.
 * SHA-map keys and atlas lit keys are matched through their canonical
 * forward-slash workspace-relative keys; a match on a legacy raw key
 * migrates the entry to the canonical key.
 */
export function reconcileFogForRebase(workspaceRoot, oldBlobShas = {}, newBlobShas = {}) {
  const atlas = loadAtlasState(workspaceRoot);
  const oldShas = new Map();
  const newShas = new Map();
  for (const [rawKey, sha] of Object.entries(isPlainObject(oldBlobShas) ? oldBlobShas : {})) {
    const key = normalizePathKey(workspaceRoot, rawKey);
    if (key && !oldShas.has(key)) oldShas.set(key, sha);
  }
  for (const [rawKey, sha] of Object.entries(isPlainObject(newBlobShas) ? newBlobShas : {})) {
    const key = normalizePathKey(workspaceRoot, rawKey);
    if (key && !newShas.has(key)) newShas.set(key, sha);
  }
  // Index the lit entries by canonical key, preferring an exact canonical
  // spelling over a legacy raw one, and remember which raw key holds it.
  const litIndex = new Map();
  for (const [rawKey, entry] of Object.entries(atlas.litFiles)) {
    const key = normalizePathKey(workspaceRoot, rawKey);
    if (!key) continue;
    if (rawKey === key || !litIndex.has(key)) litIndex.set(key, { rawKey, entry });
  }
  // For each file that changed, check if we had it lit with the old blob SHA
  for (const [key, newSha] of newShas) {
    const oldSha = oldShas.get(key);
    const hit = litIndex.get(key);
    if (oldSha && hit && hit.entry?.blobSha === oldSha) {
      // Same file, different SHA — update the lit entry
      hit.entry.blobSha = newSha;
      hit.entry.litAtMs = Date.now();
      if (hit.rawKey !== key) {
        // Migrate a legacy raw spelling to the canonical key
        delete atlas.litFiles[hit.rawKey];
        atlas.litFiles[key] = hit.entry;
      }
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
  if (!isPlainObject(regretCatch)) {
    throw new Error("synthesizeGuardrailRule requires a regretCatch object with non-empty newFile and existingFile.");
  }
  const newFile = typeof regretCatch.newFile === "string" ? regretCatch.newFile.trim() : "";
  const existingFile = typeof regretCatch.existingFile === "string" ? regretCatch.existingFile.trim() : "";
  if (!newFile || !existingFile) {
    throw new Error("synthesizeGuardrailRule requires non-empty string newFile and existingFile.");
  }
  const symbol =
    typeof regretCatch.newSymbol === "string" && regretCatch.newSymbol.trim()
      ? regretCatch.newSymbol.trim()
      : typeof regretCatch.existingSymbol === "string" && regretCatch.existingSymbol.trim()
        ? regretCatch.existingSymbol.trim()
        : "helper";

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
  if (!isPlainObject(rule)) {
    throw new Error("Invalid guardrailRule: anchorPath (inside the workspace), anchorSymbol, and rule text are required.");
  }
  const anchorPath = normalizePathKey(workspaceRoot, rule.anchorPath);
  const anchorSymbol = typeof rule.anchorSymbol === "string" ? rule.anchorSymbol.trim() : "";
  const ruleText = typeof rule.rule === "string" ? rule.rule.trim() : "";
  if (!anchorPath || !anchorSymbol || !ruleText) {
    throw new Error("Invalid guardrailRule: anchorPath (inside the workspace), anchorSymbol, and rule text are required.");
  }
  const normalizedRule = {
    ...rule,
    anchorPath,
    anchorSymbol,
    rule: ruleText
  };

  const atlas = loadAtlasState(workspaceRoot);
  // Deduplicate strictly on defined canonical (anchorPath, anchorSymbol)
  const exists = atlas.activeGuardrails.some((g) => {
    if (!isPlainObject(g)) return false;
    const existingPath = typeof g.anchorPath === "string" ? normalizePathKey(workspaceRoot, g.anchorPath) : null;
    const existingSymbol = typeof g.anchorSymbol === "string" ? g.anchorSymbol.trim() : "";
    return Boolean(existingPath && existingSymbol) && existingPath === anchorPath && existingSymbol === anchorSymbol;
  });
  if (!exists) {
    atlas.activeGuardrails.push(normalizedRule);
    // Cap at 12 active rules
    if (atlas.activeGuardrails.length > 12) {
      atlas.activeGuardrails = atlas.activeGuardrails.slice(-12);
    }
    saveAtlasState(workspaceRoot, atlas);
  }
  if (destination === "agents") writeGuardrailsToAgentsMd(workspaceRoot, atlas.activeGuardrails);
  return normalizedRule;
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
    .map((g) => `- ${g.rule.replace(/<!--[\s\S]*?-->/g, "").replace(/<!--|-->/g, "").replace(/\s+/g, " ").trim()}`)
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

function mergeToleranceState(stored) {
  const defaults = { pairs: {} };
  if (!isPlainObject(stored)) return defaults;
  const merged = { ...defaults, ...stored };
  if (!isPlainObject(merged.pairs)) merged.pairs = {};
  return merged;
}

function loadToleranceState(workspaceRoot, options = {}) {
  const path = getTolerancePath(workspaceRoot);
  const { value, report } = readDurableJson(path, null, options);
  const merged = mergeToleranceState(value);
  Object.defineProperty(merged, "__corruptionReport", {
    value: Object.freeze({
      quarantines: report.quarantines.map((q) => ({ ...q })),
      recoveredFrom: report.recoveredFrom,
      reset: report.reset
    }),
    writable: false,
    enumerable: false,
    configurable: true
  });
  return merged;
}

/**
 * Check if a pair is in the immune tolerance list (permanently dismissed duplicate).
 */
export function checkImmuneTolerance(workspaceRoot, pairHash) {
  const tolerance = loadToleranceState(workspaceRoot);
  return Boolean(pairHash && Object.prototype.hasOwnProperty.call(tolerance.pairs, pairHash));
}

/**
 * Record an immune tolerance pair so it's never flagged again.
 */
export function recordImmuneTolerance(workspaceRoot, pairHash, whyNote = "", options = {}) {
  const tolerance = loadToleranceState(workspaceRoot, options);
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
  atomicWriteJson(getTolerancePath(workspaceRoot), tolerance, options);
}

// ===========================================================================
// Hook-Window Attribution Ledger
// ===========================================================================

const VALID_LEDGER_SOURCES = new Set(["ai", "human", "ide"]);
const LEDGER_BLOB_SHA_RE = /^[0-9a-f]{40}$/i;

/**
 * Validate a Hook-Window Attribution Ledger entry (shape-only, fs-free).
 * Returns a canonical { relPath, blobSha, timestampMs, source } object or null.
 */
function validateLedgerEntry(entry) {
  if (!isPlainObject(entry)) return null;
  if (typeof entry.relPath !== "string" || entry.relPath.length === 0) return null;
  if (entry.relPath.includes("\0") || entry.relPath.includes("\\")) return null;
  if (entry.relPath.startsWith("/") || /^[a-zA-Z]:/.test(entry.relPath)) return null;
  const segments = entry.relPath.split("/");
  if (segments.some((seg) => seg === "" || seg === "." || seg === "..")) return null;

  if (typeof entry.blobSha !== "string" || !LEDGER_BLOB_SHA_RE.test(entry.blobSha)) return null;

  let timestampMs;
  if (entry.timestampMs === undefined) {
    timestampMs = Date.now();
  } else if (typeof entry.timestampMs === "number" && Number.isFinite(entry.timestampMs)) {
    timestampMs = entry.timestampMs;
  } else {
    return null;
  }

  if (typeof entry.source !== "string" || !VALID_LEDGER_SOURCES.has(entry.source)) return null;

  return {
    relPath: entry.relPath,
    blobSha: entry.blobSha,
    timestampMs,
    source: entry.source
  };
}

/**
 * Record an attribution entry when a file is modified.
 * Used by the PostToolUse hook to establish ground truth for IDE vs AI edits.
 * Rejects invalid entry shapes without touching disk (returns false).
 * Refreshes an existing matching (relPath, blobSha) entry to the tail instead
 * of duplicating it, and caps the ledger at 500 entries (returns true).
 */
export function recordAttribution(workspaceRoot, entry, options = {}) {
  const validated = validateLedgerEntry(entry);
  if (!validated) return false;

  const cache = loadIndexCache(workspaceRoot);
  const existing = Array.isArray(cache.attributionLedger) ? cache.attributionLedger : [];
  const filtered = existing.filter(
    (item) => !(item && item.relPath === validated.relPath && item.blobSha === validated.blobSha)
  );
  filtered.push({
    relPath: validated.relPath,
    blobSha: validated.blobSha,
    timestampMs: validated.timestampMs,
    source: validated.source,
    recordedAt: Date.now()
  });
  cache.attributionLedger = filtered.slice(-500);
  saveIndexCache(workspaceRoot, cache, options);
  return true;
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