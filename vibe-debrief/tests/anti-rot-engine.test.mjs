import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

import {
  autoClearFog,
  buildHotRing,
  checkFreshnessGate,
  checkGuardrailAnchors,
  checkImmuneTolerance,
  classifyEdit,
  classifyProvenance,
  computeBlastRadius,
  computeCognitiveUnfamiliarity,
  computeCyclomaticComplexityDelta,
  computeLitVsFogged,
  computeWinnowingFingerprints,
  detectBigFiveAiGuesses,
  detectReuseAndRegrets,
  detectShadowDependencyBloat,
  fnv1a32,
  getCachedFingerprints,
  hashStructuralPair,
  loadActiveGuardrails,
  loadAtlasState,
  loadIndexCache,
  normalizeLexicalTokens,
  populateIndexCache,
  recordAttribution,
  recordImmuneTolerance,
  reconcileFogForRebase,
  saveAtlasState,
  saveGuardrailRule,
  saveIndexCache,
  synthesizeGuardrailRule,
  updateFogLedger
} from "../scripts/anti-rot-engine.mjs";
import { getFileBlobSha } from "../scripts/live-repo-engine.mjs";
import { createTempWorkspace } from "./helpers.mjs";

// ---------------------------------------------------------------------------
// Helpers
//
// anti-rot-engine writes its state under <workspace>/.zcode/. ensureDir()
// derives the parent directory with path.dirname and mkdirSync(recursive),
// so the engine creates .zcode itself on the first write — including on
// win32 backslash-joined paths (covered by the no-.zcode case below). Every
// other case pre-creates .zcode so it exercises state logic directly.
// ---------------------------------------------------------------------------

const HEX_SHA = /^[0-9a-f]{40}$/;
const hexSha = (seed) => String(seed).padStart(40, "a");
const ATLAS_PATH = (root) => join(root, ".zcode", "vibe-debrief-atlas.json");
const INDEX_PATH = (root) => join(root, ".zcode", "vibe-debrief-index.json");
const TOLERANCE_PATH = (root) => join(root, ".zcode", "anti-rot-tolerance.json");

function createStateWorkspace(options = {}) {
  const workspace = createTempWorkspace({ prefix: "vibe-debrief-antirot-", ...options });
  workspace.write(".zcode/.keep", "");
  workspace.indexPath = INDEX_PATH(workspace.root);
  workspace.atlasPath = ATLAS_PATH(workspace.root);
  workspace.tolerancePath = TOLERANCE_PATH(workspace.root);
  workspace.readIndex = () => JSON.parse(readFileSync(workspace.indexPath, "utf8"));
  workspace.readAtlas = () => JSON.parse(readFileSync(workspace.atlasPath, "utf8"));
  return workspace;
}

function seedIndex(workspace, partial) {
  saveIndexCache(workspace.root, {
    version: 1,
    fingerprints: {},
    importGraph: {},
    blobShaMap: {},
    attributionLedger: [],
    ...partial
  });
}

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();

// ---------------------------------------------------------------------------
// Tier 0: index cache
// ---------------------------------------------------------------------------

describe("anti-rot-engine index cache", () => {
  it("returns the documented default cache when nothing is stored", () => {
    const workspace = createStateWorkspace();
    try {
      const cache = loadIndexCache(workspace.root);
      assert.deepEqual(Object.keys(cache).sort(), [
        "attributionLedger",
        "blobShaMap",
        "fingerprints",
        "importGraph",
        "tokenCounts",
        "updatedAt",
        "version"
      ]);
      assert.equal(cache.version, 1);
      assert.deepEqual(cache.fingerprints, {});
      assert.deepEqual(cache.tokenCounts, {});
      assert.deepEqual(cache.importGraph, {});
      assert.deepEqual(cache.attributionLedger, []);
      assert.equal(cache.updatedAt, null);
    } finally {
      workspace.cleanup();
    }
  });

  it("round-trips saved state and stamps updatedAt", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "a.js": ["b.js"] }, blobShaMap: { "b.js": "sha-b" } });
      assert.equal(existsSync(workspace.indexPath), true);
      const cache = loadIndexCache(workspace.root);
      assert.deepEqual(cache.importGraph, { "a.js": ["b.js"] });
      assert.equal(cache.blobShaMap["b.js"], "sha-b");
      assert.match(cache.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    } finally {
      workspace.cleanup();
    }
  });

  it("leaves no .tmp sibling behind after an atomic write", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      assert.equal(existsSync(`${workspace.indexPath}.tmp`), false);
      assert.deepEqual(readdirSync(join(workspace.root, ".zcode")).filter((n) => n.endsWith(".tmp")), []);
      assert.equal(statSync(workspace.indexPath).size > 0, true);
    } finally {
      workspace.cleanup();
    }
  });

  it("falls back to the default cache when the stored JSON is corrupt", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.indexPath, "{ truncated", "utf8");
      const cache = loadIndexCache(workspace.root);
      assert.deepEqual(cache.fingerprints, {});
      assert.deepEqual(cache.attributionLedger, []);
      // The corrupt file itself is untouched until the next write.
      assert.equal(readFileSync(workspace.indexPath, "utf8"), "{ truncated");
      const zcodeFiles = readdirSync(join(workspace.root, ".zcode"));
      assert.equal(zcodeFiles.some((f) => f.includes(".corrupt-")), false, "volatile index must not produce quarantine files");

      // recordAttribution rebuilds valid JSON without error
      assert.equal(
        recordAttribution(workspace.root, { relPath: "src/a.js", blobSha: "1".repeat(40), source: "ai", timestampMs: Date.now() }),
        true
      );
      const rebuilt = JSON.parse(readFileSync(workspace.indexPath, "utf8"));
      assert.equal(Array.isArray(rebuilt.attributionLedger), true);
      assert.equal(rebuilt.attributionLedger[0]?.relPath, "src/a.js");
    } finally {
      workspace.cleanup();
    }
  });

  it("serves cached fingerprints by key and misses cleanly", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": ["deadbeef"] } });
      assert.deepEqual(getCachedFingerprints(workspace.root, "a.js"), ["deadbeef"]);
      assert.equal(getCachedFingerprints(workspace.root, "missing"), null);
    } finally {
      workspace.cleanup();
    }
  });

  it("writes state into a workspace that has no .zcode directory yet", () => {
    // ensureDir() derives the parent with path.dirname and mkdirSync(recursive),
    // so the first write creates .zcode itself. On win32 the path helpers join
    // with backslashes, which used to defeat a lastIndexOf("/") parent lookup
    // (the first write threw ENOENT); this test pins the fix.
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-no-zcode-" });
    try {
      if (process.platform === "win32") {
        assert.ok(INDEX_PATH(workspace.root).includes("\\"), "win32 state paths must be backslash-joined");
      }
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      assert.doesNotThrow(() => saveIndexCache(workspace.root, { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {}, attributionLedger: [] }));
      assert.equal(existsSync(INDEX_PATH(workspace.root)), true);
      assert.doesNotThrow(() => recordImmuneTolerance(workspace.root, "pair-1", "note"));
      assert.equal(existsSync(TOLERANCE_PATH(workspace.root)), true);
      assert.doesNotThrow(() => autoClearFog(workspace.root, "a.js", "sha"));
      assert.equal(existsSync(ATLAS_PATH(workspace.root)), true);
      assert.deepEqual(readdirSync(join(workspace.root, ".zcode")).filter((name) => name.endsWith(".tmp")), []);
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Index cache population (Story 10.4)
// ---------------------------------------------------------------------------

function createPopulationFixtureWorkspace() {
  return createStateWorkspace({
    files: {
      "lib/util.js": 'import { helper } from "./helper.js";\nexport function computeUtil(value) {\n  const stepOne = helper(value);\n  return stepOne * 2 + 10;\n}\n',
      "lib/helper.js": 'export function helper(x) {\n  const result = x * 3;\n  return result - 5;\n}\n',
      "src/alpha.js": 'export function processAlpha(items) {\n  let acc = 0;\n  for (const x of items) {\n    if (x > 0) acc += x;\n  }\n  return acc + 1;\n}\n',
      "src/beta.js": 'export function processBeta(items) {\n  let acc = 0;\n  for (const x of items) {\n    if (x > 0) acc += x;\n  }\n  return acc + 2;\n}\n',
      "island.js": 'export function isolatedFunction(text) {\n  const parts = text.split("-");\n  return parts.reverse().join("_");\n}\n',
      "tiny.js": 'const x = 1;\n',
      "node_modules/x.js": 'export const externalVal = 42;\n'
    }
  });
}

describe("anti-rot-engine index-cache population", () => {
  it("populates index cache fields from a fixture workspace scan", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    const workspace = createPopulationFixtureWorkspace();
    try {
      const res = populateIndexCache(workspace.root);
      assert.equal(res.saved, true);
      assert.equal(res.truncated, false);
      assert.ok(res.files >= 5, `expected files >= 5, got ${res.files}`);
      assert.ok(res.hashed >= 5, `expected hashed >= 5, got ${res.hashed}`);
      assert.ok(res.fingerprinted >= 4, `expected fingerprinted >= 4, got ${res.fingerprinted}`);

      const cache = loadIndexCache(workspace.root);
      // importGraph contains lib/util.js -> ["lib/helper.js"] and zero node_modules pseudo-targets
      assert.deepEqual(cache.importGraph, { "lib/util.js": ["lib/helper.js"] });
      assert.equal(Object.keys(cache.importGraph).some((k) => k.includes("node_modules")), false);

      // blobShaMap keys are forward-slash and values are 40-hex SHAs
      assert.ok(Object.keys(cache.blobShaMap).length >= 5);
      for (const [key, sha] of Object.entries(cache.blobShaMap)) {
        assert.equal(key.includes("\\"), false, `key must be forward-slash: ${key}`);
        assert.match(sha, HEX_SHA);
      }

      // getCachedFingerprints round-trips via blobSha
      const alphaSha = cache.blobShaMap["src/alpha.js"];
      assert.ok(alphaSha, "src/alpha.js must have a blob SHA");
      const cachedFps = getCachedFingerprints(workspace.root, alphaSha);
      assert.ok(Array.isArray(cachedFps) && cachedFps.length > 0);
      const alphaContent = readFileSync(join(workspace.root, "src/alpha.js"), "utf8");
      const expectedFps = computeWinnowingFingerprints(normalizeLexicalTokens(alphaContent, "javascript"));
      assert.deepEqual(cachedFps, expectedFps);

      // tokenCounts is recorded under blobSha
      assert.ok(typeof cache.tokenCounts[alphaSha] === "number" && cache.tokenCounts[alphaSha] >= 12);

      // tiny.js is hashed into blobShaMap but has no fingerprints (<7 tokens)
      const tinySha = cache.blobShaMap["tiny.js"];
      assert.ok(tinySha, "tiny.js must have a blob SHA");
      assert.equal(cache.fingerprints[tinySha], undefined);

      // node_modules/x.js is absent from cache
      assert.equal(cache.blobShaMap["node_modules/x.js"], undefined);
      assert.equal(cache.fingerprints["node_modules/x.js"], undefined);
    } finally {
      workspace.cleanup();
    }
  });

  it("detects near-twins once and suppresses via immune tolerance after scan", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    const workspace = createPopulationFixtureWorkspace();
    try {
      populateIndexCache(workspace.root);
      const catches = detectReuseAndRegrets(workspace.root, { files: ["src/alpha.js", "src/beta.js"] });
      assert.equal(catches.length, 1, `expected exactly 1 catch, got ${JSON.stringify(catches)}`);
      assert.ok(catches[0].sharedFingerprints >= 1);
      assert.ok(catches[0].confidence >= 0.82);

      const pairHash = hashStructuralPair("src/alpha.js", "src/beta.js");
      recordImmuneTolerance(workspace.root, pairHash, "intentional near-twin");
      assert.equal(checkImmuneTolerance(workspace.root, pairHash), true);

      const afterTolerance = detectReuseAndRegrets(workspace.root, { files: ["src/alpha.js", "src/beta.js"] });
      assert.deepEqual(afterTolerance, []);
    } finally {
      workspace.cleanup();
    }
  });

  it("preserves existing cache entries and attribution ledger across partial scans", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    const workspace = createPopulationFixtureWorkspace();
    try {
      populateIndexCache(workspace.root);
      const initialCache = loadIndexCache(workspace.root);
      const alphaSha = initialCache.blobShaMap["src/alpha.js"];
      assert.ok(alphaSha);

      recordAttribution(workspace.root, { relPath: "src/alpha.js", blobSha: alphaSha, source: "ai", timestampMs: 1234567 });

      const partialRes = populateIndexCache(workspace.root, { filePaths: ["lib/util.js"] });
      assert.equal(partialRes.saved, true);

      const reloaded = loadIndexCache(workspace.root);
      assert.equal(reloaded.blobShaMap["src/alpha.js"], alphaSha, "src/alpha.js blob SHA must survive partial scan");
      assert.ok(reloaded.fingerprints[alphaSha], "src/alpha.js fingerprints must survive partial scan");
      assert.equal(reloaded.attributionLedger.length, 1);
      assert.equal(reloaded.attributionLedger[0].relPath, "src/alpha.js");
      assert.equal(reloaded.attributionLedger[0].blobSha, alphaSha);
    } finally {
      workspace.cleanup();
    }
  });

  it("handles empty and invalid workspace roots safely without throwing", () => {
    const emptyWs = createStateWorkspace();
    try {
      const emptyRes = populateIndexCache(emptyWs.root);
      assert.deepEqual(emptyRes, { files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: true });
      const cache = loadIndexCache(emptyWs.root);
      assert.deepEqual(cache.importGraph, {});
      assert.deepEqual(cache.blobShaMap, {});
    } finally {
      emptyWs.cleanup();
    }

    assert.deepEqual(populateIndexCache(""), { files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: false });
    assert.deepEqual(populateIndexCache(null), { files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: false });
    assert.deepEqual(populateIndexCache(undefined), { files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: false });
    assert.deepEqual(populateIndexCache(42), { files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: false });
  });
});

// ---------------------------------------------------------------------------
// Attribution ledger
// ---------------------------------------------------------------------------

describe("anti-rot-engine attribution ledger", () => {
  it("appends an entry with a recording timestamp", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      const shaA = "a".repeat(40);
      const shaB = "b".repeat(40);
      assert.equal(recordAttribution(workspace.root, { relPath: "src/a.js", blobSha: shaA, timestampMs: 11, source: "ai" }), true);
      assert.equal(recordAttribution(workspace.root, { relPath: "src/b.js", blobSha: shaB, timestampMs: 12, source: "ide" }), true);
      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 2);
      assert.deepEqual(ledger[0].relPath, "src/a.js");
      assert.equal(ledger[0].blobSha, shaA);
      assert.equal(ledger[0].source, "ai");
      assert.equal(ledger[0].timestampMs, 11);
      assert.equal(typeof ledger[0].recordedAt, "number");
      assert.equal(ledger[1].source, "ide");
    } finally {
      workspace.cleanup();
    }
  });

  it("rejects invalid entry shapes without writing", () => {
    const validSha = "a".repeat(40);
    const invalidEntries = [
      null,
      42,
      "x",
      [],
      { relPath: 123, blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "src\\win.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "../escape.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "a/../b.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "./a.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "/abs.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "C:/x.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "src/a\0.js", blobSha: validSha, timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: "sha-a", timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: "", timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: "a".repeat(39), timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: "a".repeat(41), timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: "z".repeat(40), timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: 123, timestampMs: 1, source: "ai" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: NaN, source: "ai" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: Infinity, source: "ai" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: "12", source: "ai" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: null, source: "ai" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: 1, source: "robot" },
      { relPath: "src/a.js", blobSha: validSha, timestampMs: 1 }
    ];

    const bareWorkspace = createStateWorkspace();
    try {
      for (const bad of invalidEntries) {
        assert.equal(recordAttribution(bareWorkspace.root, bad), false, `must reject ${JSON.stringify(bad)}`);
        assert.equal(existsSync(bareWorkspace.indexPath), false, `must not create index for ${JSON.stringify(bad)}`);
      }
      assert.deepEqual(readdirSync(join(bareWorkspace.root, ".zcode")).filter((n) => n.endsWith(".tmp")), []);
    } finally {
      bareWorkspace.cleanup();
    }

    const seededWorkspace = createStateWorkspace();
    try {
      seedIndex(seededWorkspace, { importGraph: { "keep.js": [] } });
      const priorText = readFileSync(seededWorkspace.indexPath, "utf8");
      for (const bad of invalidEntries) {
        assert.equal(recordAttribution(seededWorkspace.root, bad), false);
      }
      assert.equal(readFileSync(seededWorkspace.indexPath, "utf8"), priorText, "pre-seeded index must stay byte-identical");

      // Valid shapes: canonical relPath (including ..-prefixed filename),
      // omitted timestampMs defaults to finite Date.now(), extra keys stripped.
      assert.equal(
        recordAttribution(seededWorkspace.root, {
          relPath: "..foo.txt",
          blobSha: "ABCDEF0123456789abcdef0123456789ABCDEF01",
          source: "human",
          extraField: "drop-me"
        }),
        true
      );
      const stored = seededWorkspace.readIndex().attributionLedger;
      assert.equal(stored.length, 1);
      assert.deepEqual(Object.keys(stored[0]).sort(), ["blobSha", "recordedAt", "relPath", "source", "timestampMs"]);
      assert.equal(stored[0].relPath, "..foo.txt");
      assert.equal(stored[0].source, "human");
      assert.equal(Number.isFinite(stored[0].timestampMs), true);
      assert.equal(Number.isFinite(stored[0].recordedAt), true);
    } finally {
      seededWorkspace.cleanup();
    }
  });

  it("caps the ledger at 500 entries and keeps the newest ones", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      for (let i = 0; i < 600; i++) {
        assert.equal(
          recordAttribution(workspace.root, { relPath: `f${i}.js`, blobSha: hexSha(i), timestampMs: i, source: "ai" }),
          true
        );
      }
      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 500, "the ledger must stay bounded at 500");
      assert.equal(ledger[0].relPath, "f100.js", "the oldest entries must be evicted first");
      assert.equal(ledger.at(-1).relPath, "f599.js");
    } finally {
      workspace.cleanup();
    }
  });

  it("refreshes a duplicate relPath+blobSha instead of duplicating it", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      const shaX = "a".repeat(40);
      const shaY = "b".repeat(40);
      const shaZ = "c".repeat(40);
      assert.equal(recordAttribution(workspace.root, { relPath: "m.js", blobSha: shaX, timestampMs: 1, source: "ai" }), true);
      assert.equal(recordAttribution(workspace.root, { relPath: "other.js", blobSha: shaY, timestampMs: 2, source: "ai" }), true);
      assert.equal(recordAttribution(workspace.root, { relPath: "another.js", blobSha: shaZ, timestampMs: 3, source: "human" }), true);
      assert.equal(recordAttribution(workspace.root, { relPath: "m.js", blobSha: shaX, timestampMs: 4, source: "ide" }), true);

      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 3, "duplicate relPath+blobSha must refresh rather than append");
      assert.deepEqual(ledger.map((e) => e.relPath), ["other.js", "another.js", "m.js"]);
      assert.equal(ledger[2].blobSha, shaX);
      assert.equal(ledger[2].source, "ide");
      assert.equal(ledger[2].timestampMs, 4);
      assert.equal(Number.isFinite(ledger[2].recordedAt), true);
    } finally {
      workspace.cleanup();
    }
  });

  it("repairs a cache that has no attributionLedger key", () => {
    const workspace = createStateWorkspace();
    try {
      saveIndexCache(workspace.root, { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {} });
      assert.equal(recordAttribution(workspace.root, { relPath: "n.js", blobSha: "b".repeat(40), source: "ai" }), true);
      const ledger = workspace.readIndex().attributionLedger;
      assert.deepEqual(ledger.map((e) => e.relPath), ["n.js"]);
      assert.equal(Number.isFinite(ledger[0].timestampMs), true);
    } finally {
      workspace.cleanup();
    }
  });

  it("classifies recorded AI and IDE edits, and defaults unknown edits to human", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      const shaAi = "a1".repeat(20);
      const shaIde = "1de0".repeat(10);
      recordAttribution(workspace.root, { relPath: "ai.js", blobSha: shaAi, timestampMs: 1, source: "ai" });
      recordAttribution(workspace.root, { relPath: "ide.js", blobSha: shaIde, timestampMs: 2, source: "ide" });
      assert.equal(classifyEdit(workspace.root, "ai.js", shaAi), "ai");
      assert.equal(classifyEdit(workspace.root, "ide.js", shaIde), "human");
      assert.equal(classifyEdit(workspace.root, "ai.js", "0".repeat(40)), "human");
      assert.equal(classifyEdit(workspace.root, "never-seen.js", "f".repeat(40)), "human");
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps the ledger readable when writes repeat back-to-back", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      for (let i = 0; i < 25; i++) {
        assert.equal(recordAttribution(workspace.root, { relPath: `src/f${i}.mjs`, blobSha: hexSha(i), source: "ai" }), true);
      }
      const cache = workspace.readIndex();
      assert.equal(cache.attributionLedger.length, 25);
      assert.deepEqual(cache.attributionLedger.map((e) => e.relPath).slice(-3), [
        "src/f22.mjs",
        "src/f23.mjs",
        "src/f24.mjs"
      ]);
      assert.deepEqual(readdirSync(join(workspace.root, ".zcode")).filter((name) => name.endsWith(".tmp")), []);
    } finally {
      workspace.cleanup();
    }
  });

  it("merges both attributions when two writers interleave their updates", () => {
    // recordAttribution reloads the latest on-disk index and saveIndexCache
    // re-reads the ledger at save time, so a writer holding a stale snapshot
    // merges on top of the newer file instead of clobbering it. The exact
    // interleaving (load, load, save, save) is replayed deterministically;
    // real cross-process concurrency is stressed separately in the
    // "atomic writes and concurrency" suite at the end of this file.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      const writerA = loadIndexCache(workspace.root);
      const writerB = loadIndexCache(workspace.root);
      writerA.attributionLedger.push({ relPath: "src/a.mjs", blobSha: "sha-a", source: "ai" });
      saveIndexCache(workspace.root, writerA);
      writerB.attributionLedger.push({ relPath: "src/b.mjs", blobSha: "sha-b", source: "ai" });
      saveIndexCache(workspace.root, writerB);
      const relPaths = workspace.readIndex().attributionLedger.map((e) => e.relPath).sort();
      assert.deepEqual(relPaths, ["src/a.mjs", "src/b.mjs"], "neither attribution may be lost");
    } finally {
      workspace.cleanup();
    }
  });

  it("collapses a refreshed key instead of resurrecting the stale disk copy", () => {
    const workspace = createStateWorkspace();
    try {
      const shaSame = "5a3e".repeat(10);
      seedIndex(workspace, {
        attributionLedger: [
          { legacyGarbage: true },
          { relPath: "m.js", blobSha: shaSame, timestampMs: 1, source: "ai", recordedAt: 1 }
        ]
      });
      const writer = loadIndexCache(workspace.root);
      writer.attributionLedger = [
        { relPath: "m.js", blobSha: shaSame, timestampMs: 2, source: "ide", recordedAt: 2 }
      ];
      saveIndexCache(workspace.root, writer);
      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 2, "legacy non-keyable entry survives while the refreshed key collapses to one entry");
      assert.deepEqual(ledger[0], { legacyGarbage: true });
      assert.equal(ledger[1].relPath, "m.js");
      assert.equal(ledger[1].source, "ide");
      assert.equal(ledger[1].timestampMs, 2);
    } finally {
      workspace.cleanup();
    }
  });

  it("uses the newest matching ledger entry and honors the timestamp argument", () => {
    const workspace = createStateWorkspace();
    try {
      const shaSame = "5a3e".repeat(10);
      // Write legacy duplicate entries directly to disk (bypassing saveIndexCache's
      // keyed merge) to verify classifyEdit's latest-match and timestamp-limit contract.
      writeFileSync(
        workspace.indexPath,
        JSON.stringify({
          version: 1,
          fingerprints: {},
          importGraph: {},
          blobShaMap: {},
          attributionLedger: [
            { relPath: "m.js", blobSha: shaSame, timestampMs: 1, source: "ai" },
            { relPath: "m.js", blobSha: shaSame, timestampMs: 2, source: "ide" }
          ]
        }),
        "utf8"
      );
      assert.equal(classifyEdit(workspace.root, "m.js", shaSame, 2), "human");
      assert.equal(classifyEdit(workspace.root, "m.js", shaSame, 1), "ai");
      assert.equal(classifyEdit(workspace.root, "m.js", shaSame), "human");
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Tier 0: hot ring + freshness gate
// ---------------------------------------------------------------------------

describe("anti-rot-engine hot ring and freshness gate", () => {
  it("collects touched files, cached 1-hop importers and utility directories", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {
        importGraph: { "src/app.js": ["lib/util.js"], "src/other.js": ["vendor/pkg.js"] },
        blobShaMap: { "lib/util.js": "s1", "lib/deep/other.js": "s2", "utils/helpers.mjs": "s3", "src/app.js": "s4" }
      });
      const ring = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"] });
      assert.ok(ring.files.includes("lib/util.js"), JSON.stringify(ring.files));
      assert.ok(ring.files.includes("src/app.js"), "1-hop importer must join the ring");
      assert.ok(ring.files.includes("utils/helpers.mjs"), "utility directories must join the ring");
      assert.ok(!ring.files.includes("vendor/pkg.js"), "unrelated importers stay out");
      assert.equal(ring.scope, "1-hop");
    } finally {
      workspace.cleanup();
    }
  });

  it("caps the ring at maxScan and reports a partial scope", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { blobShaMap: { "lib/a.js": "1", "lib/b.js": "2", "lib/c.js": "3" } });
      const ring = buildHotRing(workspace.root, { touchedFiles: ["x.js", "y.js"], maxScan: 2 });
      assert.equal(ring.files.length, 2);
      assert.equal(ring.scope, "partial");
    } finally {
      workspace.cleanup();
    }
  });

  it("honors custom includeDirs and never throws on non-string touched paths", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { blobShaMap: { "vendor/a.js": "1", "lib/b.js": "2" } });
      const ring = buildHotRing(workspace.root, { touchedFiles: [], includeDirs: ["vendor"] });
      assert.ok(ring.files.includes("vendor/a.js"), JSON.stringify(ring.files));
      assert.ok(!ring.files.includes("lib/b.js"));

      const weird = buildHotRing(workspace.root, { touchedFiles: [42, null, {}] });
      assert.equal(Array.isArray(weird.files), true, "non-string entries must not crash the ring builder");
    } finally {
      workspace.cleanup();
    }
  });

  it("normalizes backslash and absolute paths to the indexed posix key", () => {
    // Story 10.3: every caller spelling of the same file collapses onto the
    // single forward-slash key the index uses — backslash, "./" prefixes,
    // internal "..", and absolute paths inside the workspace — while escaping
    // spellings are refused outright. Cached graph and blobShaMap keys spelled
    // with backslashes normalize too.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {
        importGraph: { "src/app.js": ["lib/util.js"] },
        blobShaMap: { "lib/util.js": "s1", "lib/other.js": "s2" }
      });
      const backslash = buildHotRing(workspace.root, { touchedFiles: [`lib${"\\"}util.js`] });
      assert.deepEqual(backslash.files, ["lib/util.js", "src/app.js"]);
      assert.deepEqual(
        buildHotRing(workspace.root, { touchedFiles: [join(workspace.root, "lib", "util.js")] }).files,
        ["lib/util.js", "src/app.js"],
        "an absolute path inside the workspace resolves to the indexed key"
      );

      // Mixed duplicate spellings deduplicate to one ring entry; the three
      // escaping spellings must never reach ring.files.
      const mixed = buildHotRing(workspace.root, {
        touchedFiles: [
          `lib${"\\"}util.js`,
          join(workspace.root, "lib", "util.js"),
          "./lib/util.js",
          "lib/sub/../util.js",
          "../outside.js",
          `..${"\\"}outside.js`,
          join(dirname(workspace.root), "outside.js")
        ]
      });
      assert.deepEqual(mixed.files, ["lib/util.js", "src/app.js"], JSON.stringify(mixed.files));

      // Backslash keys inside the cached import graph and blobShaMap match as
      // if they had been stored canonical.
      seedIndex(workspace, {
        importGraph: { "src\\app.js": ["lib\\util.js"] },
        blobShaMap: { "lib\\util.js": "s1", "utils\\helpers.mjs": "s3", "lib/other.js": "s2" }
      });
      const cachedWin = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"] });
      assert.deepEqual(cachedWin.files, ["lib/util.js", "src/app.js", "utils/helpers.mjs"], JSON.stringify(cachedWin.files));
    } finally {
      workspace.cleanup();
    }
  });

  it("honors touched, 1-hop, and full scope values with distinct file sets", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {
        importGraph: { "src/app.js": ["lib/util.js"], "src/entry.js": ["src/app.js"] },
        blobShaMap: {
          "lib/util.js": "s1",
          "src/app.js": "s2",
          "src/entry.js": "s3",
          "utils/helpers.mjs": "s4",
          "lib/other.js": "s5",
          "features/dash.js": "s6"
        }
      });
      const touchedRing = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"], scope: "touched" });
      assert.deepEqual(touchedRing.files, ["lib/util.js"]);
      assert.equal(touchedRing.scope, "touched");

      const oneHop = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"], scope: "1-hop" });
      assert.equal(oneHop.scope, "1-hop");
      assert.ok(oneHop.files.includes("lib/util.js"), JSON.stringify(oneHop.files));
      assert.ok(oneHop.files.includes("src/app.js"), "the 1-hop importer must join the ring");
      assert.ok(oneHop.files.includes("utils/helpers.mjs"), "utility directories join the 1-hop ring");
      assert.ok(!oneHop.files.includes("src/entry.js"), "2-hop importers stay out of the 1-hop ring");
      assert.ok(!oneHop.files.includes("lib/other.js"), "same-top-dir siblings stay out of the 1-hop ring");
      assert.ok(!oneHop.files.includes("features/dash.js"), "unrelated files stay out of the 1-hop ring");

      const full = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"], scope: "full" });
      assert.equal(full.scope, "full");
      for (const file of oneHop.files) {
        assert.ok(full.files.includes(file), `full must keep every 1-hop file (${file})`);
      }
      assert.ok(full.files.includes("src/entry.js"), "full expands to 2-hop files");
      assert.ok(full.files.includes("lib/other.js"), "full expands to same-top-dir siblings");
      assert.ok(full.files.includes("features/dash.js"), "full expands to unrelated indexed files");
      assert.ok(touchedRing.files.length < oneHop.files.length, "each scope value must change hotRing.files");
      assert.ok(oneHop.files.length < full.files.length, "each scope value must change hotRing.files");

      // Unknown scope values fall back to the default 1-hop behavior.
      assert.deepEqual(
        buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"], scope: "bogus" }).files,
        oneHop.files
      );

      // The maxScan cap still applies to a full scan and reports partial.
      const capped = buildHotRing(workspace.root, { touchedFiles: ["lib/util.js"], scope: "full", maxScan: 3 });
      assert.equal(capped.files.length, 3);
      assert.equal(capped.scope, "partial");
    } finally {
      workspace.cleanup();
    }
  });

  it("treats an empty snapshot as fresh", () => {
    const workspace = createStateWorkspace();
    try {
      assert.deepEqual(checkFreshnessGate(workspace.root, {}), { fresh: true, stale: [] });
      assert.deepEqual(checkFreshnessGate(workspace.root, null), { fresh: true, stale: [] });
    } finally {
      workspace.cleanup();
    }
  });

  it("flags a path the batch lookup does not return as stale", () => {
    const workspace = createStateWorkspace();
    try {
      const gate = checkFreshnessGate(workspace.root, { "ghost.js": "0".repeat(40) });
      assert.equal(gate.fresh, false);
      assert.deepEqual(gate.stale, ["ghost.js"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("compares the same working-tree SHA source on both sides of the gate", {
    // Story 9.1 rewired checkFreshnessGate onto detectFileChanges, so both
    // sides of the gate read the same unified working-tree blob SHAs (8.6)
    // through resolveWorkspacePath containment (8.1).
    // Pre-fix review finding: "Freshness and staleness checks are unreliable"
    // — the gate read staged-index SHAs while litFiles entries were written
    // from getFileBlobSha (working tree), and after an unstaged edit of a
    // tracked file it returned {fresh:true,stale:[]} on win32.
    skip: gitAvailable ? false : "git binary is not available",
  }, () => {
    const workspace = createStateWorkspace({ files: { "a.txt": "one\n" } });
    try {
      const init = spawnSync("git", ["init", "-q", "-b", "main"], { cwd: workspace.root, encoding: "utf8", windowsHide: true });
      assert.equal(init.status, 0, init.stderr);
      spawnSync("git", ["add", "a.txt"], { cwd: workspace.root, encoding: "utf8", windowsHide: true });
      const before = getFileBlobSha(workspace.root, "a.txt");
      assert.match(before, HEX_SHA);
      workspace.write("a.txt", "one\ntwo\nthree\n");
      const gate = checkFreshnessGate(workspace.root, { "a.txt": before });
      assert.deepEqual(gate.stale, ["a.txt"], "an unstaged edit must be reported stale");
      assert.equal(gate.fresh, false);
      // Same source both sides: the current working-tree SHA now reads fresh,
      // and "./" spellings normalize to the same entry via containment.
      const current = getFileBlobSha(workspace.root, "a.txt");
      assert.match(current, HEX_SHA);
      assert.deepEqual(checkFreshnessGate(workspace.root, { "./a.txt": current }), { fresh: true, stale: [] });
      // Escaping keys are refused by resolveWorkspacePath and fail safe stale.
      assert.deepEqual(checkFreshnessGate(workspace.root, { "../outside.txt": current }), {
        fresh: false,
        stale: ["../outside.txt"]
      });
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Tier 1: lexical normalization + winnowing
// ---------------------------------------------------------------------------

describe("anti-rot-engine lexical helpers", () => {
  it("slots local identifiers while preserving keywords, operators, numbers and PascalCase", () => {
    const tokens = normalizeLexicalTokens("function computeTotal(order) { return order.total + 1; }", "javascript");
    assert.equal(tokens[0], "KW:function");
    assert.ok(tokens.includes("KW:return"));
    assert.ok(tokens.includes("OP:+"));
    assert.ok(tokens.includes("NUM:1"));
    // computeTotal / order / total are all lower-start identifiers -> slots.
    const slots = tokens.filter((t) => /^\$v\d+$/.test(t));
    assert.ok(slots.length >= 3, JSON.stringify(tokens));
    assert.equal(new Set(slots).size, 3, "each distinct local identifier gets its own slot");
  });

  it("maps language keywords per profile and falls back to the JavaScript profile", () => {
    const python = normalizeLexicalTokens("def run(job):\n  return job", "python");
    assert.equal(python[0], "KW:def");
    const unknown = normalizeLexicalTokens("function x() { return 1; }", "cobol");
    assert.equal(unknown[0], "KW:function");
    assert.deepEqual(normalizeLexicalTokens("", "javascript"), []);
  });

  it("computes deterministic winnowing fingerprints within the documented cap", () => {
    assert.deepEqual(computeWinnowingFingerprints([]), []);
    assert.deepEqual(computeWinnowingFingerprints(["KW:if"]), []);
    const tokens = normalizeLexicalTokens(
      "function handler(req, res) { if (req.ok) { res.send(req.body); } else { res.fail(req.code); } return res; }",
      "javascript"
    );
    const fps = computeWinnowingFingerprints(tokens);
    assert.ok(fps.length <= 12, `cap is 12 fingerprints, got ${fps.length}`);
    assert.deepEqual(fps, computeWinnowingFingerprints(tokens), "fingerprints must be stable");
    for (const fp of fps) {
      assert.match(fp, /^[0-9a-f]{8}$/);
    }
    assert.equal(new Set(fps).size, fps.length, "selected fingerprints must be unique");
  });

  it("hashes with FNV-1a 32-bit and matches the reference vector", () => {
    assert.equal(fnv1a32("abc"), 0x1a47e90b, "FNV-1a 32 reference vector for \"abc\"");
    assert.equal(fnv1a32(""), 0x811c9dc5, "the empty string returns the offset basis");
    assert.equal(fnv1a32("a"), fnv1a32("a"));
    assert.notEqual(fnv1a32("a"), fnv1a32("b"));
    assert.ok(fnv1a32("long input ".repeat(500)) <= 0xffffffff);
  });

  it("hashes a structural pair independently of argument order", () => {
    const forward = hashStructuralPair("function a(){}", "function b(){}");
    const reverse = hashStructuralPair("function b(){}", "function a(){}");
    assert.equal(forward, reverse);
    assert.match(forward, /^[0-9a-f]{8}$/);
    assert.notEqual(forward, hashStructuralPair("function a(){}", "function c(){}"));
  });
});

// ---------------------------------------------------------------------------
// Tier 1: reuse & blast radius
// ---------------------------------------------------------------------------

describe("anti-rot-engine reuse detection", () => {
  const TWELVE = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"];

  it("reports a full duplicate above the complexity floor", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": TWELVE, "b.js": [...TWELVE] } });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] });
      assert.equal(catches.length, 1, JSON.stringify(catches));
      assert.equal(catches[0].type, "duplicate");
      assert.equal(catches[0].existingFile, "b.js");
      assert.equal(catches[0].sharedFingerprints, 12);
      assert.equal(catches[0].confidence, 1);
      assert.equal(catches[0].regretHorizon, "1h");
    } finally {
      workspace.cleanup();
    }
  });

  it("ignores uncached files and lists below the complexity floor", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": ["f1", "f2", "f3"], "b.js": ["f1", "f2", "f3"] } });
      assert.deepEqual(detectReuseAndRegrets(workspace.root, { files: ["a.js"] }), []);
      assert.deepEqual(detectReuseAndRegrets(workspace.root, { files: [] }), []);
      assert.deepEqual(detectReuseAndRegrets(workspace.root, {}), []);
    } finally {
      workspace.cleanup();
    }
  });

  it("applies a lower complexity floor and caps catches at maxCatches", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {
        fingerprints: {
          "a.js": ["f1", "f2", "f3"],
          "b.js": ["f1", "f2", "f3"],
          "c.js": ["f1", "f2", "f3"]
        }
      });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] }, { complexityFloor: 3, maxCatches: 1 });
      assert.equal(catches.length, 1);
      assert.equal(catches[0].type, "duplicate");
    } finally {
      workspace.cleanup();
    }
  });

  it("reports a twin pair once, not once per direction", () => {
    // Sorted hashStructuralPair and reported Set deduplicate symmetric A->B / B->A
    // pairs before the maxCatches slice.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": TWELVE, "b.js": [...TWELVE] } });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js", "b.js"] });
      assert.equal(catches.length, 1, JSON.stringify(catches));
    } finally {
      workspace.cleanup();
    }
  });

  it("skips pairs that were dismissed through immune tolerance", () => {
    // checkImmuneTolerance filters pairs against persisted tolerance records
    // before computing similarity.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": TWELVE, "b.js": [...TWELVE] } });
      recordImmuneTolerance(workspace.root, hashStructuralPair("a.js", "b.js"), "intentional duplicate");
      assert.equal(checkImmuneTolerance(workspace.root, hashStructuralPair("a.js", "b.js")), true);
      assert.deepEqual(detectReuseAndRegrets(workspace.root, { files: ["a.js", "b.js"] }), []);
    } finally {
      workspace.cleanup();
    }
  });

  it("reads fingerprints under the key documented by the cache schema", () => {
    // blobShaMap resolves path to blobSha; blobSha-keyed fingerprints round-trip
    // while direct relPath keys remain tolerated.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "sha-a": TWELVE, "sha-b": [...TWELVE] }, blobShaMap: { "a.js": "sha-a", "b.js": "sha-b" } });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] });
      assert.equal(catches.length, 1, "a blobSha-keyed cache must still produce catches");
    } finally {
      workspace.cleanup();
    }
  });

  it("gates the complexity floor on cached token counts, not the fingerprint cap", () => {
    const workspace = createStateWorkspace();
    try {
      const SEVEN_FPS = ["fp1", "fp2", "fp3", "fp4", "fp5", "fp6", "fp7"];
      const THREE_FPS = ["fp1", "fp2", "fp3"];

      // 1. Over-floor token count (30) with under-floor fingerprint count (7):
      // With default complexityFloor: 12, this must be caught.
      seedIndex(workspace, {
        fingerprints: { "sha-a": SEVEN_FPS, "sha-b": [...SEVEN_FPS] },
        blobShaMap: { "a.js": "sha-a", "b.js": "sha-b" },
        tokenCounts: { "sha-a": 30, "sha-b": 30 }
      });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] });
      assert.equal(catches.length, 1, "over-floor token count must be caught even with <12 fingerprints");
      assert.equal(catches[0].type, "duplicate");

      // 2. Under-floor token count (6) with fingerprints present:
      // Must be skipped under floor 12.
      seedIndex(workspace, {
        fingerprints: { "sha-a": SEVEN_FPS, "sha-b": [...SEVEN_FPS] },
        blobShaMap: { "a.js": "sha-a", "b.js": "sha-b" },
        tokenCounts: { "sha-a": 6, "sha-b": 6 }
      });
      const skipped = detectReuseAndRegrets(workspace.root, { files: ["a.js"] });
      assert.deepEqual(skipped, [], "under-floor token count must be skipped");

      // 3. Legacy cache without tokenCounts:
      // Falls back to fpList.length so existing behavior is preserved.
      seedIndex(workspace, {
        fingerprints: { "a.js": THREE_FPS, "b.js": [...THREE_FPS] }
      });
      assert.deepEqual(detectReuseAndRegrets(workspace.root, { files: ["a.js"] }), [], "default floor 12 skips 3 fingerprints");
      const legacyCatches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] }, { complexityFloor: 3 });
      assert.equal(legacyCatches.length, 1, "custom floor 3 catches 3 fingerprints");
    } finally {
      workspace.cleanup();
    }
  });
});

describe("anti-rot-engine blast radius", () => {
  it("returns a local contour when nothing imports the file", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "src/app.js": ["src/other.js"] } });
      assert.deepEqual(computeBlastRadius(workspace.root, "src/lonely.js"), {
        fanIn: 0,
        crossModule: 0,
        repoWide: false,
        contourRings: 1
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("counts importers and cross-directory boundaries from the cached graph", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "x/a.js": ["lib/s.js"], "y/b.js": ["lib/s.js"] } });
      const radius = computeBlastRadius(workspace.root, "lib/s.js");
      assert.equal(radius.fanIn, 2);
      assert.equal(radius.crossModule, 2);
      assert.equal(radius.repoWide, false);
      assert.equal(radius.contourRings, 1);
    } finally {
      workspace.cleanup();
    }
  });

  it("escalates contour rings and repo-wide flags with fan-in and spread", () => {
    const workspace = createStateWorkspace();
    try {
      const crossThree = { "m1/a.js": ["lib/s.js"], "m2/b.js": ["lib/s.js"], "m3/c.js": ["lib/s.js"] };
      seedIndex(workspace, { importGraph: crossThree });
      assert.equal(computeBlastRadius(workspace.root, "lib/s.js").contourRings, 2);

      const repoWide = {};
      for (let i = 0; i < 10; i++) repoWide[`mod${i}/file${i}.js`] = ["lib/s.js"];
      seedIndex(workspace, { importGraph: repoWide });
      const wide = computeBlastRadius(workspace.root, "lib/s.js");
      assert.equal(wide.fanIn, 10);
      assert.equal(wide.repoWide, true);
      assert.equal(wide.contourRings, 3);
    } finally {
      workspace.cleanup();
    }
  });

  it("honors an explicitly supplied import graph", () => {
    // Story 10.3: reverse edges build unconditionally from whichever graph is
    // in play — an explicit argument or the cached index graph — so the
    // findings fixture returns fanIn 2 / crossModule 2 both ways, and every
    // caller spelling of the target lands on the same posix key.
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: {} });
      const fixture = { "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] };
      const explicit = computeBlastRadius(workspace.root, "lib/a.js", fixture);
      assert.deepEqual(explicit, { fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 });

      seedIndex(workspace, { importGraph: fixture });
      const cached = computeBlastRadius(workspace.root, "lib/a.js");
      assert.deepEqual(cached, explicit, "cached and explicit graphs must agree exactly");

      for (const spelling of ["lib\\a.js", "./lib/a.js", join(workspace.root, "lib", "a.js")]) {
        assert.deepEqual(
          computeBlastRadius(workspace.root, spelling, fixture),
          { fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 },
          `spelling ${spelling} must match the canonical key`
        );
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("normalizes backslash/absolute graph keys, deduplicates importer spellings, and refuses escaping paths", () => {
    const workspace = createStateWorkspace();
    try {
      // "x\\b.js" and "x/b.js" collapse to one importer; the absolute target
      // spelling matches the canonical key.
      const messy = {
        "x\\b.js": ["lib\\a.js"],
        "x/b.js": ["./lib/a.js"],
        "y/c.js": [join(workspace.root, "lib", "a.js")],
        "z/esc.js": ["../outside.js"]
      };
      const radius = computeBlastRadius(workspace.root, "lib/a.js", messy);
      assert.deepEqual(radius, { fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 }, JSON.stringify(radius));

      // Escaping and invalid caller targets report a zero blast radius —
      // even though the graph contains an escaping target spelling.
      const zero = { fanIn: 0, crossModule: 0, repoWide: false, contourRings: 1 };
      assert.deepEqual(computeBlastRadius(workspace.root, "../outside.js", messy), zero);
      assert.deepEqual(computeBlastRadius(workspace.root, `..${"\\"}outside.js`, messy), zero);
      assert.deepEqual(computeBlastRadius(workspace.root, "", messy), zero);
      assert.deepEqual(computeBlastRadius(workspace.root, null, messy), zero);
      assert.deepEqual(computeBlastRadius(workspace.root, 42, messy), zero);

      // Prototype-named files resolve through the Map-based reverse edges
      // without colliding with Object.prototype members.
      const proto = { "a.js": ["constructor"], "b.js": ["toString"] };
      assert.deepEqual(
        computeBlastRadius(workspace.root, "constructor", proto),
        { fanIn: 1, crossModule: 0, repoWide: false, contourRings: 1 }
      );
      assert.deepEqual(
        computeBlastRadius(workspace.root, "toString", proto),
        { fanIn: 1, crossModule: 0, repoWide: false, contourRings: 1 }
      );
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Provenance + Big-5 heuristics
// ---------------------------------------------------------------------------

describe("anti-rot-engine provenance classification", () => {
  it("trusts an IDE ledger entry as ground truth", () => {
    assert.equal(classifyProvenance("src/a.js", [], [], [{ relPath: "src/a.js", source: "ide" }]), "human-decided");
    assert.equal(
      classifyProvenance("src/a.js", [{ added: "const q = 1;" }], [], [{ relPath: "src/a.js", source: "ai" }]),
      "ai-proposed"
    );
  });

  it("reads human markers from // comments", () => {
    assert.equal(classifyProvenance("src/a.js", [{ added: "// intentionally keep this branch" }], [], []), "human-decided");
    assert.equal(classifyProvenance("src/a.js", [{ added: "// MUST keep the legacy header" }], [], []), "human-decided");
  });

  it("escalates unprompted inventions to ai-guessed-assumption", () => {
    const hunks = [{ added: "const delay = 800;\napp.use(cors());" }];
    assert.equal(classifyProvenance("src/a.js", hunks, [], []), "ai-guessed-assumption");
    assert.equal(classifyProvenance("src/a.js", hunks, ["delay", "800", "cors"], []), "ai-proposed");
  });

  it("defaults to ai-proposed when nothing else matches", () => {
    assert.equal(classifyProvenance("src/a.js", [{ added: "const sum = a + b;" }], [], []), "ai-proposed");
    assert.equal(classifyProvenance("src/a.js", [], [], []), "ai-proposed");
  });

  // Story 10.5 grounding contract: only informative tokens — unique,
  // lowercased, >= 4 chars, never a GROUNDING_STOPWORD — can ground a hunk,
  // each must whole-word match the added code, and BOTH token coverage
  // (>= 3 tokens, >= 60% of informative tokens) and substantive added-line
  // coverage (>= 50%) are required before code classifies as human-decided.

  it("does not call ungrounded code Human-Decided on short prompt tokens", () => {
    const added = "const abc = 1;\nconst def = 2;\n";
    const promptTokens = ["c", "o", "n", "s", "t", "a", "b", "d", "e", "f", "=", "1"];
    assert.equal(classifyProvenance("src/a.js", [{ added }], promptTokens, []), "ai-proposed");
  });

  it("does not ground a substring-only token overlap", () => {
    assert.equal(
      classifyProvenance("src/a.js", [{ added: 'import { transformMetadata } from "./x.js";' }], ["port", "form", "data"], []),
      "ai-proposed"
    );
  });

  it("never calls an AI-written hunk Human-Decided on unrelated prompt tokens", () => {
    const added = "function computeTax(amount) { return amount * 0.2; }";
    assert.equal(classifyProvenance("src/a.js", [{ added }], ["deploy", "docker", "cluster", "ingress"], []), "ai-proposed");
  });

  it("does not let one grounded line ratify a large ungrounded hunk", () => {
    const added = ["const alpha = beta + gamma;", ...Array.from({ length: 19 }, (_, i) => `const pad${i} = ${i} * 2;`)].join("\n");
    assert.equal(classifyProvenance("src/a.js", [{ added }], ["alpha", "beta", "gamma"], []), "ai-proposed");
  });

  it("excludes stopword-only prompts from grounding", () => {
    const added = "import { x } from './a.js';\nexport const fn = () => { return x; };";
    const promptTokens = ["import", "from", "export", "const", "return"];
    assert.equal(classifyProvenance("src/a.js", [{ added }], promptTokens, []), "ai-proposed");
  });

  it("ground-truths a genuinely prompted hunk as Human-Decided", () => {
    const added = "function calculateDiscount(invoice) {\n  return invoice.subtotal * discountRate;\n}";
    assert.equal(classifyProvenance("src/a.js", [{ added }], ["calculateDiscount", "invoice", "subtotal"], []), "human-decided");
  });

  it("survives regex metacharacters inside prompt tokens", () => {
    const added = "const value = foo.bar + 'a+b';";
    assert.equal(classifyProvenance("src/a.js", [{ added }], ["foo.bar", "a+b", "(test)", "[0]"], []), "ai-proposed");
  });

  it("resolves the newest matching ledger entry and trusts ide or human sources", () => {
    const ledger = [
      { relPath: "src/a.js", source: "ide", timestampMs: 1 },
      { relPath: "src/a.js", source: "ai", timestampMs: 2 }
    ];
    assert.equal(classifyProvenance("src/a.js", [], [], ledger), "ai-proposed");
    assert.equal(classifyProvenance("src/a.js", [], [], [{ relPath: "src/a.js", source: "ide" }]), "human-decided");
    assert.equal(classifyProvenance("src/a.js", [], [], [{ relPath: "src/a.js", source: "human" }]), "human-decided");
    assert.equal(classifyProvenance("src\\a.js", [], [], [{ relPath: "./src/a.js", source: "ide" }]), "human-decided");
  });

  it("recognizes human markers in hash-comment and dash-comment languages", () => {
    assert.equal(classifyProvenance("tools/x.py", [{ added: "# intentionally keep this fallback" }], [], []), "human-decided");
    assert.equal(classifyProvenance("db/schema.sql", [{ added: "-- intentionally denormalized for read speed" }], [], []), "human-decided");
    assert.equal(classifyProvenance("src/a.js", [{ added: "x = 1; // intentionally left rough" }], [], []), "human-decided");
  });

  it("stays throw-free on null and malformed inputs", () => {
    assert.equal(classifyProvenance("a.js", null, null, null), "ai-proposed");
  });
});

describe("anti-rot-engine Big-5 AI-guess detection", () => {
  it("flags invented timeouts that the prompt never mentioned", () => {
    const guesses = detectBigFiveAiGuesses([{ added: "const timeout = 4500;" }]);
    assert.deepEqual(guesses.map((g) => g.type), ["invented-timeout"]);
    assert.equal(guesses[0].value, "4500");
    assert.deepEqual(detectBigFiveAiGuesses([{ added: "const timeout = 4500;" }], ["4500"]), []);
  });

  it("flags silent catch-and-fallback returns", () => {
    const guesses = detectBigFiveAiGuesses([{ added: "} catch (err) { return []; }" }]);
    assert.ok(guesses.some((g) => g.type === "silent-fallback"), JSON.stringify(guesses));
  });

  it("flags new third-party imports and invented config keys", () => {
    const guesses = detectBigFiveAiGuesses([
      { added: "import express from 'express';\nconst token = process.env.SUPER_SECRET_TOKEN;" }
    ]);
    assert.ok(guesses.some((g) => g.type === "new-dependency" && g.value === "express"), JSON.stringify(guesses));
    assert.ok(guesses.some((g) => g.type === "invented-env-key" && g.value === "SUPER_SECRET_TOKEN"), JSON.stringify(guesses));
  });

  it("flags security relaxations and suppresses prompted ones", () => {
    const guesses = detectBigFiveAiGuesses([{ added: "app.use(cors()); res.setHeader('Access-Control-Allow-Origin', '*');" }]);
    assert.ok(guesses.some((g) => g.type === "security-relaxation"), JSON.stringify(guesses));
    const prompted = detectBigFiveAiGuesses([{ added: "app.use(cors());" }], ["cors"]);
    assert.deepEqual(prompted, []);
  });

  it("returns nothing for an empty or unrelated diff", () => {
    assert.deepEqual(detectBigFiveAiGuesses([]), []);
    assert.deepEqual(detectBigFiveAiGuesses([{ added: "const label = 'Readable label';" }]), []);
  });

  // Story 10.5 Big-5 contract: statement-scoped import patterns (never SQL
  // `from` prose or commented imports), node:/built-in exclusion, short and
  // scoped package extraction, plausible-identifier timeout forms, bounded
  // brace-balanced catch scanning, and authorization matches gated to real
  // relaxation contexts (a bare header read is never a relaxation).

  it("never calls a Node built-in a new dependency", () => {
    const bare = detectBigFiveAiGuesses([{ added: "const fs = require('crypto');" }]);
    assert.deepEqual(bare.filter((g) => g.type === "new-dependency"), []);
    const prefixed = detectBigFiveAiGuesses([{ added: "import { randomUUID } from 'node:crypto';" }]);
    assert.deepEqual(prefixed.filter((g) => g.type === "new-dependency"), []);
    const subpath = detectBigFiveAiGuesses([{ added: "import { readFile } from 'fs/promises';" }]);
    assert.deepEqual(subpath.filter((g) => g.type === "new-dependency"), []);
  });

  it("catches short and scoped package names", () => {
    const short = detectBigFiveAiGuesses([{ added: "import { z } from 'zod';" }]);
    assert.ok(short.some((g) => g.type === "new-dependency" && g.value === "zod"), JSON.stringify(short));
    const scoped = detectBigFiveAiGuesses([{ added: "import { x } from '@scope/pkg';" }]);
    assert.ok(scoped.some((g) => g.type === "new-dependency" && g.value === "@scope/pkg"), JSON.stringify(scoped));
    const subpath = detectBigFiveAiGuesses([{ added: "import { y } from '@scope/pkg/sub';" }]);
    assert.ok(subpath.some((g) => g.type === "new-dependency" && g.value === "@scope/pkg"), JSON.stringify(subpath));
    const acme = detectBigFiveAiGuesses([{ added: "import { thing } from '@acme/thing';" }]);
    assert.ok(acme.some((g) => g.type === "new-dependency" && g.value === "@acme/thing"), JSON.stringify(acme));
    const prompted = detectBigFiveAiGuesses([{ added: "import { z } from 'zod';" }], ["zod"]);
    assert.deepEqual(prompted.filter((g) => g.type === "new-dependency"), []);
  });

  it("does not report SQL from-strings or commented imports as dependencies", () => {
    const sql = detectBigFiveAiGuesses([{ added: "const q = 'SELECT * from \"users\"';" }]);
    assert.deepEqual(sql.filter((g) => g.type === "new-dependency"), [], JSON.stringify(sql));
    const commented = detectBigFiveAiGuesses([{ added: "// import fake from 'chalk';" }]);
    assert.deepEqual(commented.filter((g) => g.type === "new-dependency"), [], JSON.stringify(commented));
  });

  it("does not flag a plain read of an authorization header", () => {
    const reads = [
      "const header = req.headers.authorization;",
      "if (req.headers.authorization) {}",
      "const token = headers.get('Authorization');"
    ];
    for (const added of reads) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.deepEqual(guesses.filter((g) => g.type === "security-relaxation"), [], JSON.stringify(guesses));
    }
  });

  it("flags genuine authorization and TLS relaxations unless prompted", () => {
    const relaxations = [
      "authorization: false",
      "authorization = 'none'",
      "skipAuthorization = true",
      "requireAuth: false",
      "rejectUnauthorized: false",
      "allowUnauthorized: true"
    ];
    for (const added of relaxations) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.ok(guesses.some((g) => g.type === "security-relaxation"), `${added}: ${JSON.stringify(guesses)}`);
      const suppressed = detectBigFiveAiGuesses([{ added }], ["authorization"]);
      assert.deepEqual(suppressed.filter((g) => g.type === "security-relaxation"), [], added);
    }
  });

  it("scopes invented-timeout detection to plausible identifier and call forms", () => {
    const flagged = [
      "const timeout = 4500;",
      "setTimeout(() => retryFetch(), 5000);",
      "AbortSignal.timeout(3000)",
      "const requestTimeoutMs = 2500;"
    ];
    for (const added of flagged) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.ok(guesses.some((g) => g.type === "invented-timeout"), `${added}: ${JSON.stringify(guesses)}`);
    }
    const clean = [
      "// timeout: 5000",
      "const s = \"timeout: 5000\";",
      "if (timeout === 4500) {}",
      "retry(3);"
    ];
    for (const added of clean) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.deepEqual(guesses.filter((g) => g.type === "invented-timeout"), [], `${added}: ${JSON.stringify(guesses)}`);
    }
    assert.deepEqual(detectBigFiveAiGuesses([{ added: "const timeout = 4500;" }], ["4500"]), []);
  });

  it("bounds silent-fallback detection across nested blocks", () => {
    const flagged = [
      "} catch (err) { return []; }",
      "} catch (err) { if (debug) { log(err); } return []; }",
      "} catch { resolve(null); }"
    ];
    for (const added of flagged) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.ok(guesses.some((g) => g.type === "silent-fallback"), `${added}: ${JSON.stringify(guesses)}`);
    }
    const clean = [
      "} catch (err) { log({ default: true }); throw err; }",
      "} catch (err) { items.map((x) => { return x.id; }); throw err; }"
    ];
    for (const added of clean) {
      const guesses = detectBigFiveAiGuesses([{ added }]);
      assert.deepEqual(guesses.filter((g) => g.type === "silent-fallback"), [], `${added}: ${JSON.stringify(guesses)}`);
    }
  });

  it("never bleeds an unclosed catch into the function that follows it", () => {
    const added = "} catch (err) {\n  throw err;\nfunction next() {\n  return 42;\n}";
    const guesses = detectBigFiveAiGuesses([{ added }]);
    assert.deepEqual(guesses.filter((g) => g.type === "silent-fallback"), [], JSON.stringify(guesses));
  });

  it("stays throw-free on null and malformed inputs", () => {
    assert.deepEqual(detectBigFiveAiGuesses(null, null), []);
  });

  it("documents the shadow-dependency scan as an empty stub", () => {
    const workspace = createStateWorkspace();
    try {
      assert.deepEqual(detectShadowDependencyBloat(workspace.root, ["react"]), []);
    } finally {
      workspace.cleanup();
    }
  });
});

describe("anti-rot-engine complexity and unfamiliarity metrics", () => {
  it("deltas branch-inducing tokens between added and removed lines", () => {
    assert.deepEqual(computeCyclomaticComplexityDelta([{ added: "if (a && b) { return 1; }", removed: "while (c) { }" }]), {
      addedBranches: 2,
      removedBranches: 1,
      delta: 1
    });
    assert.deepEqual(computeCyclomaticComplexityDelta([]), { addedBranches: 0, removedBranches: 0, delta: 0 });
    assert.deepEqual(computeCyclomaticComplexityDelta(undefined), { addedBranches: 0, removedBranches: 0, delta: 0 });
  });

  it("scales cognitive unfamiliarity into the three documented bands", () => {
    assert.equal(computeCognitiveUnfamiliarity("a.js").interpretation, "familiar");
    assert.equal(computeCognitiveUnfamiliarity("a.js").score, 0);
    assert.equal(computeCognitiveUnfamiliarity("a.js", { aiLineRatio: 0.5 }).score, 0.25);
    assert.equal(computeCognitiveUnfamiliarity("a.js", { aiLineRatio: 0.6 }).interpretation, "unfamiliar");
    const extreme = computeCognitiveUnfamiliarity("a.js", {
      aiLineRatio: 1,
      daysSinceHumanTouch: 90,
      symbolChurnVelocity: 40
    });
    assert.equal(extreme.score, 1, "each signal is clamped before weighting");
    assert.equal(extreme.interpretation, "very-unfamiliar");
    const echo = computeCognitiveUnfamiliarity("a.js", { aiLineRatio: 0.42, daysSinceHumanTouch: 3, symbolChurnVelocity: 1 });
    assert.equal(echo.aiLineRatio, 0.42);
    assert.equal(echo.daysSinceHumanTouch, 3);
    assert.equal(echo.symbolChurnVelocity, 1);
  });
});

// ---------------------------------------------------------------------------
// Atlas: fog ledger, lit/fogged physics, guardrails, tolerance
// ---------------------------------------------------------------------------

describe("anti-rot-engine atlas state", () => {
  it("returns the documented default atlas and round-trips writes", () => {
    const workspace = createStateWorkspace();
    try {
      const fresh = loadAtlasState(workspace.root);
      assert.deepEqual(Object.keys(fresh).sort(), [
        "activeGuardrails",
        "humanDecided",
        "immuneTolerance",
        "litFiles",
        "provenanceLedger",
        "updatedAt",
        "version"
      ]);
      assert.deepEqual(fresh.litFiles, {});
      assert.deepEqual(fresh.activeGuardrails, []);
      assert.equal(fresh.__corruptionReport?.reset, false);

      fresh.litFiles["a.js"] = { blobSha: "sha-a", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 };
      saveAtlasState(workspace.root, fresh);
      const reloaded = loadAtlasState(workspace.root);
      assert.equal(reloaded.litFiles["a.js"].blobSha, "sha-a");
      assert.match(reloaded.updatedAt, /Z$/);
      assert.equal(existsSync(`${workspace.atlasPath}.tmp`), false);
    } finally {
      workspace.cleanup();
    }
  });

  it("falls back to the default atlas when the stored file is not JSON and quarantines corrupt bytes", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "}{ nope", "utf8");
      const atlas = loadAtlasState(workspace.root);
      assert.deepEqual(atlas.litFiles, {});
      assert.deepEqual(atlas.activeGuardrails, []);
      assert.equal(existsSync(workspace.atlasPath), false, "original path holds nothing until the next save");
      assert.equal(atlas.__corruptionReport?.reset, true);
      assert.equal(atlas.__corruptionReport?.recoveredFrom, null);
      assert.equal(atlas.__corruptionReport?.quarantines?.length, 1);
      const q = atlas.__corruptionReport.quarantines[0];
      assert.equal(q.filePath, workspace.atlasPath);
      assert.equal(q.reason, "unparseable");
      assert.ok(q.quarantinePath && existsSync(q.quarantinePath));
      assert.equal(readFileSync(q.quarantinePath, "utf8"), "}{ nope");
    } finally {
      workspace.cleanup();
    }
  });

  it("quarantines a durable atlas file whose top level is a non-object", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "[]", "utf8");
      const atlas = loadAtlasState(workspace.root);
      assert.deepEqual(atlas.litFiles, {});
      assert.equal(atlas.__corruptionReport?.reset, true);
      assert.equal(atlas.__corruptionReport?.quarantines?.length, 1);
      assert.equal(atlas.__corruptionReport?.quarantines[0]?.reason, "invalid-top-level-type");
      assert.ok(existsSync(atlas.__corruptionReport.quarantines[0].quarantinePath));
      assert.equal(readFileSync(atlas.__corruptionReport.quarantines[0].quarantinePath, "utf8"), "[]");
    } finally {
      workspace.cleanup();
    }
  });

  it("merges a structurally incomplete atlas with the defaults", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "{}", "utf8");
      assert.doesNotThrow(() => autoClearFog(workspace.root, "y.js", "sha-y"));
      assert.doesNotThrow(() => updateFogLedger(workspace.root, [{ relPath: "z.js", blobSha: "sha-z", source: "ai" }]));
      assert.doesNotThrow(() => reconcileFogForRebase(workspace.root, { "y.js": "sha-old" }, { "y.js": "sha-new" }));
      assert.doesNotThrow(() => saveGuardrailRule(workspace.root, { anchorPath: "y.js", anchorSymbol: "sym", rule: "keep" }));
      assert.doesNotThrow(() => computeLitVsFogged(workspace.root, {}, { files: ["y.js", "z.js"] }));
      assert.equal(loadAtlasState(workspace.root).litFiles["y.js"].blobSha, "sha-y");
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps durable atlas data when the stored file is unparseable", () => {
    const workspace = createStateWorkspace();
    try {
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: { "keep.js": { blobSha: "sha-keep", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 } },
        humanDecided: {},
        provenanceLedger: { "keep.js": "human-decided" },
        immuneTolerance: {},
        activeGuardrails: [{ anchorPath: "keep.js", anchorSymbol: "k", rule: "keep this" }]
      });
      const durable = readFileSync(workspace.atlasPath, "utf8");
      const corruptBytes = durable.slice(0, 40);
      writeFileSync(workspace.atlasPath, corruptBytes, "utf8"); // truncate -> invalid JSON

      const directlyLoaded = loadAtlasState(workspace.root);
      assert.ok(directlyLoaded.__corruptionReport?.recoveredFrom?.endsWith(".bak"));
      assert.equal(directlyLoaded.__corruptionReport?.reset, false);
      assert.equal(directlyLoaded.__corruptionReport?.quarantines?.length, 1);
      const qPath = directlyLoaded.__corruptionReport.quarantines[0].quarantinePath;
      assert.ok(qPath && existsSync(qPath));
      assert.equal(readFileSync(qPath, "utf8"), corruptBytes);

      autoClearFog(workspace.root, "new.js", "sha-new");
      const atlas = loadAtlasState(workspace.root);
      assert.equal(atlas.litFiles["keep.js"]?.blobSha, "sha-keep", "prior lit entries must survive");
      assert.equal(atlas.activeGuardrails.length, 1, "prior guardrails must survive");
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps provided fields across a save when atlas is partial, filling missing fields with defaults", () => {
    const workspace = createStateWorkspace();
    try {
      const partial = {
        litFiles: { "orig.js": { blobSha: "sha-orig", litAtMs: 10, inspectedSymbols: [], aiChurnSinceLit: 0 } },
        activeGuardrails: [{ anchorPath: "orig.js", anchorSymbol: "sym", rule: "rule text" }]
      };
      writeFileSync(workspace.atlasPath, JSON.stringify(partial), "utf8");

      autoClearFog(workspace.root, "added.js", "sha-added");
      const reloaded = loadAtlasState(workspace.root);

      assert.equal(reloaded.litFiles["orig.js"]?.blobSha, "sha-orig", "provided litFiles must survive");
      assert.equal(reloaded.litFiles["added.js"]?.blobSha, "sha-added", "added litFiles must be present");
      assert.equal(reloaded.activeGuardrails.length, 1, "provided activeGuardrails must survive");
      assert.deepEqual(reloaded.humanDecided, {}, "missing humanDecided filled with defaults");
      assert.deepEqual(reloaded.immuneTolerance, {}, "missing immuneTolerance filled with defaults");
    } finally {
      workspace.cleanup();
    }
  });

  it("quarantines both main and backup atlas files when both are corrupt", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "{ bad main", "utf8");
      writeFileSync(workspace.atlasPath + ".bak", "{ bad bak", "utf8");

      const atlas = loadAtlasState(workspace.root);
      assert.deepEqual(atlas.litFiles, {});
      assert.equal(atlas.__corruptionReport?.reset, true);
      assert.equal(atlas.__corruptionReport?.recoveredFrom, null);
      assert.equal(atlas.__corruptionReport?.quarantines?.length, 2);

      const qMain = atlas.__corruptionReport.quarantines.find((q) => q.filePath === workspace.atlasPath);
      const qBak = atlas.__corruptionReport.quarantines.find((q) => q.filePath === workspace.atlasPath + ".bak");
      assert.ok(qMain?.quarantinePath && existsSync(qMain.quarantinePath));
      assert.ok(qBak?.quarantinePath && existsSync(qBak.quarantinePath));
      assert.equal(readFileSync(qMain.quarantinePath, "utf8"), "{ bad main");
      assert.equal(readFileSync(qBak.quarantinePath, "utf8"), "{ bad bak");
    } finally {
      workspace.cleanup();
    }
  });

  it("maintains report hygiene: __corruptionReport is non-enumerable and never persisted", () => {
    const workspace = createStateWorkspace();
    try {
      const loaded = loadAtlasState(workspace.root);
      assert.ok(loaded.__corruptionReport);
      assert.equal(Object.keys(loaded).includes("__corruptionReport"), false);

      saveAtlasState(workspace.root, loaded);
      const rawText = readFileSync(workspace.atlasPath, "utf8");
      assert.equal(rawText.includes("__corruptionReport"), false);
      const parsed = JSON.parse(rawText);
      assert.deepEqual(Object.keys(parsed).sort(), [
        "activeGuardrails",
        "humanDecided",
        "immuneTolerance",
        "litFiles",
        "provenanceLedger",
        "updatedAt",
        "version"
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("rolls fog back on AI edits and keeps Lit on human edits", () => {
    const workspace = createStateWorkspace();
    try {
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: { "ai.js": { blobSha: "old", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 } },
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: []
      });
      const atlas = updateFogLedger(workspace.root, [
        { relPath: "ai.js", blobSha: "new", source: "ai" },
        { relPath: "human.js", blobSha: "h1", source: "human" },
        { relPath: "ide.js", blobSha: "i1", source: "ide" }
      ]);
      assert.equal(atlas.litFiles["ai.js"], undefined, "an AI edit must un-lit the file");
      assert.equal(atlas.provenanceLedger["ai.js"], "ai-proposed");
      assert.equal(atlas.litFiles["human.js"].blobSha, "h1");
      assert.equal(atlas.humanDecided["human.js"].source, "git-commit");
      assert.equal(atlas.litFiles["ide.js"].blobSha, "i1");
      assert.equal(atlas.humanDecided["ide.js"].source, "edit");
      assert.equal(atlas.provenanceLedger["ide.js"], "human-decided");
      // The mutation is durable, not just returned.
      assert.equal(loadAtlasState(workspace.root).litFiles["human.js"].blobSha, "h1");
    } finally {
      workspace.cleanup();
    }
  });

  it("splits the hot ring into lit, fogged and neutral buckets", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    const workspace = createStateWorkspace({ files: { "lit.js": "stable\n", "changed.js": "one\n" } });
    try {
      const litSha = getFileBlobSha(workspace.root, "lit.js");
      const changedSha = getFileBlobSha(workspace.root, "changed.js");
      assert.match(litSha, HEX_SHA);
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: { "lit.js": { blobSha: litSha }, "changed.js": { blobSha: changedSha } },
        humanDecided: {},
        provenanceLedger: { "proposed.js": "ai-proposed", "decided.js": "human-decided" },
        immuneTolerance: {},
        activeGuardrails: []
      });
      workspace.write("changed.js", "one\ntwo\n"); // churn after the lit snapshot
      const result = computeLitVsFogged(workspace.root, null, {
        files: ["lit.js", "changed.js", "proposed.js", "decided.js", "unknown.js"]
      });
      assert.deepEqual(result.lit, ["lit.js", "decided.js"]);
      assert.deepEqual(result.fogged, ["changed.js", "proposed.js"]);
      assert.deepEqual(result.neutral, ["unknown.js"]);
      assert.equal(result.map["changed.js"], "fogged");
      assert.deepEqual(computeLitVsFogged(workspace.root, null, {}), {
        lit: [],
        fogged: [],
        neutral: [],
        map: {}
      });
    } finally {
      workspace.cleanup();
    }
  });

  it("never marks a file that cannot be hashed as Lit", () => {
    // computeLitVsFogged guards against null === null on deleted/unreadable
    // files, and autoClearFog refuses to store a null/empty blobSha.
    const workspace = createStateWorkspace();
    try {
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: { "ghost.js": { blobSha: null } },
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: []
      });
      const result = computeLitVsFogged(workspace.root, null, { files: ["ghost.js"] });
      assert.deepEqual(result.lit, [], "a null SHA must not count as grounded");
      assert.deepEqual(result.fogged, ["ghost.js"]);
      assert.equal(autoClearFog(workspace.root, "ghost.js", null), false, "autoClearFog must refuse null blobSha");
    } finally {
      workspace.cleanup();
    }
  });

  it("autoClearFog stores the ratified blob SHA under the given key", () => {
    const workspace = createStateWorkspace();
    try {
      autoClearFog(workspace.root, "src/lib.js", "sha-lib");
      const atlas = loadAtlasState(workspace.root);
      assert.equal(atlas.litFiles["src/lib.js"].blobSha, "sha-lib");
      assert.equal(typeof atlas.litFiles["src/lib.js"].litAtMs, "number");
      assert.deepEqual(atlas.litFiles["src/lib.js"].inspectedSymbols, []);
      assert.equal(atlas.provenanceLedger["src/lib.js"], "human-decided");
    } finally {
      workspace.cleanup();
    }
  });

  it("re-lit only the files whose old blob SHA matches during a rebase", () => {
    const workspace = createStateWorkspace();
    try {
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: {
          "moved.js": { blobSha: "old-1", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 },
          "other.js": { blobSha: "old-9", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 }
        },
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: []
      });
      const atlas = reconcileFogForRebase(workspace.root, { "moved.js": "old-1", "other.js": "old-2" }, { "moved.js": "new-1", "other.js": "new-2" });
      assert.equal(atlas.litFiles["moved.js"].blobSha, "new-1");
      assert.ok(atlas.litFiles["moved.js"].litAtMs >= 1);
      assert.equal(atlas.litFiles["other.js"].blobSha, "old-9", "a mismatched old SHA must stay untouched");
    } finally {
      workspace.cleanup();
    }
  });

  it("normalizes backslash and absolute paths across lit/fog lookups and mutators", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    // Story 10.3: backslash, "./", and absolute-inside-root spellings all
    // resolve to the single canonical forward-slash key across autoClearFog,
    // computeLitVsFogged, updateFogLedger and reconcileFogForRebase; escaping
    // paths are refused without mutating state.
    const workspace = createStateWorkspace({ files: { "src/a.js": "alpha\n", "src/b.js": "beta\n" } });
    try {
      const shaA = getFileBlobSha(workspace.root, "src/a.js");
      const shaB = getFileBlobSha(workspace.root, "src/b.js");
      assert.match(shaA, HEX_SHA);

      // autoClearFog stores canonical keys and refuses escaping paths.
      assert.equal(autoClearFog(workspace.root, `src${"\\"}a.js`, shaA), true);
      assert.equal(autoClearFog(workspace.root, join(workspace.root, "src", "b.js"), shaB), true);
      assert.equal(autoClearFog(workspace.root, "../outside.js", "sha-3"), false);
      const stored = loadAtlasState(workspace.root);
      assert.deepEqual(Object.keys(stored.litFiles), ["src/a.js", "src/b.js"], JSON.stringify(Object.keys(stored.litFiles)));
      assert.equal(stored.litFiles[`src${"\\"}a.js`], undefined, "no raw backslash key may be stored");

      // computeLitVsFogged collapses duplicate spellings onto the canonical
      // key (lit once), drops the escaping entry, and reports no misses.
      const result = computeLitVsFogged(workspace.root, null, {
        files: [
          `src${"\\"}a.js`,
          join(workspace.root, "src", "a.js"),
          "./src/a.js",
          `src${"\\"}b.js`,
          "../outside.js"
        ]
      });
      assert.deepEqual(result.lit, ["src/a.js", "src/b.js"], JSON.stringify(result));
      assert.deepEqual(result.fogged, [], JSON.stringify(result));
      assert.deepEqual(result.neutral, [], JSON.stringify(result));
      assert.deepEqual(result.map, { "src/a.js": "lit", "src/b.js": "lit" });

      // A legacy backslash key persisted by an older atlas still matches a
      // canonical ring entry via the normalized lookup.
      const legacy = computeLitVsFogged(workspace.root, {
        version: 1,
        litFiles: {},
        humanDecided: {},
        provenanceLedger: { [`src${"\\"}legacy.js`]: "human-decided" },
        immuneTolerance: {},
        activeGuardrails: []
      }, { files: ["src/legacy.js"] });
      assert.deepEqual(legacy.lit, ["src/legacy.js"]);

      // updateFogLedger rolls fog back on the canonical key even when the
      // caller spells the path with backslashes.
      const rolled = updateFogLedger(workspace.root, [
        { relPath: `src${"\\"}a.js`, blobSha: "new-sha", source: "ai" }
      ]);
      assert.equal(rolled.litFiles["src/a.js"], undefined, "an AI edit must un-lit the canonical key");
      assert.equal(rolled.provenanceLedger["src/a.js"], "ai-proposed");

      // reconcileFogForRebase matches non-canonical SHA-map keys against the
      // canonical lit entry.
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: { "src/moved.js": { blobSha: "old-1", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 } },
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: []
      });
      const rebased = reconcileFogForRebase(
        workspace.root,
        { [`src${"\\"}moved.js`]: "old-1" },
        { "./src/moved.js": "new-1" }
      );
      assert.equal(rebased.litFiles["src/moved.js"].blobSha, "new-1", JSON.stringify(rebased.litFiles));
    } finally {
      workspace.cleanup();
    }
  });
});

describe("anti-rot-engine guardrails and immune tolerance", () => {
  it("synthesizes the anchored 18-word guardrail template", () => {
    const rule = synthesizeGuardrailRule({
      newSymbol: "formatBytes",
      existingFile: "lib/format.js",
      newFile: "src/view.js",
      type: "duplicate"
    });
    assert.match(rule.id, /^guardrail-\d+$/);
    assert.equal(rule.template, "canonical-helper");
    assert.equal(rule.anchorPath, "lib/format.js");
    assert.equal(rule.anchorSymbol, "formatBytes");
    assert.equal(rule.regretType, "duplicate");
    assert.match(rule.rule, /^Reuse formatBytes in lib\/format\.js for identical logic; do not reimplement locally/);
    assert.match(rule.createdAt, /Z$/);
  });

  it("rejects catches missing newFile or existingFile instead of anchoring at unknown", () => {
    assert.throws(() => synthesizeGuardrailRule({}), /newFile and existingFile/i);
    assert.throws(() => synthesizeGuardrailRule(null), /regretCatch object/i);
    assert.throws(() => synthesizeGuardrailRule({ newFile: "a.js" }), /newFile and existingFile/i);
    assert.throws(() => synthesizeGuardrailRule({ existingFile: "b.js" }), /newFile and existingFile/i);
    assert.throws(() => synthesizeGuardrailRule({ newFile: "   ", existingFile: "b.js" }), /newFile and existingFile/i);
  });

  it("deduplicates by canonical anchor and caps active rules at twelve", () => {
    const workspace = createStateWorkspace();
    try {
      for (let i = 0; i < 14; i++) {
        saveGuardrailRule(workspace.root, { anchorPath: `lib/f${i}.js`, anchorSymbol: `s${i}`, rule: `rule ${i}` }, "memory");
      }
      const rules = loadActiveGuardrails(workspace.root);
      assert.equal(rules.length, 12, `cap is 12 rules, got ${rules.length}`);
      assert.equal(rules[0].anchorPath, "lib/f2.js", "the oldest rules must be dropped");
      assert.equal(rules.at(-1).anchorPath, "lib/f13.js");

      const before = rules.length;
      saveGuardrailRule(workspace.root, { anchorPath: "lib/f13.js", anchorSymbol: "s13", rule: "duplicate text" }, "memory");
      assert.equal(loadActiveGuardrails(workspace.root).length, before, "the same anchor must not duplicate");
      assert.equal(loadActiveGuardrails(workspace.root).at(-1).rule, "rule 13");

      // Windows backslash spelling of the same anchorPath must deduplicate too.
      saveGuardrailRule(workspace.root, { anchorPath: "lib\\f13.js", anchorSymbol: "s13", rule: "win dup" }, "memory");
      assert.equal(loadActiveGuardrails(workspace.root).length, before, "Windows separator must dedupe against POSIX key");

      // A legacy corrupt entry without anchor fields must never block or match a valid save.
      const atlas = loadAtlasState(workspace.root);
      atlas.activeGuardrails = [{ rule: "legacy corrupt" }];
      saveAtlasState(workspace.root, atlas);
      saveGuardrailRule(workspace.root, { anchorPath: "lib/fresh.js", anchorSymbol: "freshFn", rule: "Use freshFn." }, "memory");
      assert.equal(loadActiveGuardrails(workspace.root).length, 2);
      assert.equal(loadActiveGuardrails(workspace.root)[1].anchorPath, "lib/fresh.js");
    } finally {
      workspace.cleanup();
    }
  });

  it("returns an empty guardrail list when nothing was stored", () => {
    const workspace = createStateWorkspace();
    try {
      assert.deepEqual(loadActiveGuardrails(workspace.root), []);
      assert.deepEqual(checkGuardrailAnchors(workspace.root), { valid: [], brokenAnchor: [] });
    } finally {
      workspace.cleanup();
    }
  });

  it("splits guardrail anchors into valid and broken by disk presence", {
    skip: gitAvailable ? false : "git binary is not available"
  }, () => {
    const workspace = createStateWorkspace({ files: { "lib/real.js": "export const x = 1;\n" } });
    try {
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: {},
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: [
          { anchorPath: "lib/real.js", anchorSymbol: "x", rule: "reuse" },
          { anchorPath: "lib/deleted.js", anchorSymbol: "y", rule: "stale" }
        ]
      });
      const { valid, brokenAnchor } = checkGuardrailAnchors(workspace.root);
      assert.deepEqual(valid.map((r) => r.anchorPath), ["lib/real.js"]);
      assert.deepEqual(brokenAnchor.map((r) => r.anchorPath), ["lib/deleted.js"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("rejects malformed rules in saveGuardrailRule while checkGuardrailAnchors tolerates legacy corrupt entries", () => {
    const workspace = createStateWorkspace();
    try {
      for (const bad of [
        null,
        {},
        { rule: "no anchor at all" },
        { anchorPath: "lib/a.js", rule: "missing symbol" },
        { anchorPath: "lib/a.js", anchorSymbol: "   ", rule: "blank symbol" },
        { anchorPath: "lib/a.js", anchorSymbol: "x", rule: "   " },
        { anchorPath: "../outside.js", anchorSymbol: "x", rule: "escape" },
        { anchorPath: ".", anchorSymbol: "x", rule: "root self" }
      ]) {
        assert.throws(() => saveGuardrailRule(workspace.root, bad, "memory"), /Invalid guardrailRule/i);
      }
      assert.equal(existsSync(workspace.atlasPath), false, "rejected saves must not create the atlas file");

      // Legacy/corrupt entries already on disk must not crash checkGuardrailAnchors.
      saveAtlasState(workspace.root, {
        version: 1,
        litFiles: {},
        humanDecided: {},
        provenanceLedger: {},
        immuneTolerance: {},
        activeGuardrails: [{ rule: "no anchor at all" }]
      });
      assert.doesNotThrow(() => checkGuardrailAnchors(workspace.root));
    } finally {
      workspace.cleanup();
    }
  });

  it("honors destination=agents by writing an AGENTS.md managed block and rejects unknown destinations", () => {
    const workspace = createStateWorkspace();
    try {
      const agentsFile = join(workspace.root, "AGENTS.md");
      writeFileSync(agentsFile, "# Project Instructions\n\nKeep this section intact.\n", "utf8");

      saveGuardrailRule(
        workspace.root,
        { anchorPath: "lib/a.js", anchorSymbol: "x", rule: "Reuse lib/a.js helper." },
        "agents"
      );
      assert.equal(existsSync(agentsFile), true, "destination agents must write AGENTS.md");
      const first = readFileSync(agentsFile, "utf8");
      assert.match(first, /# Project Instructions/);
      assert.match(first, /Keep this section intact\./);
      assert.match(first, /<!-- vibe-debrief:guardrails -->/);
      assert.match(first, /<!-- \/vibe-debrief:guardrails -->/);
      assert.match(first, /Reuse lib\/a\.js helper\./);

      // Second save updates the managed block in place and strips bare comment tokens.
      saveGuardrailRule(
        workspace.root,
        { anchorPath: "lib/b.js", anchorSymbol: "y", rule: "Reuse lib/b.js --> avoid <!-- breakout." },
        "agents"
      );
      const second = readFileSync(agentsFile, "utf8");
      assert.match(second, /Keep this section intact\./);
      assert.equal(second.split("<!-- vibe-debrief:guardrails -->").length - 1, 1, "only one opening marker");
      assert.equal(second.split("<!-- /vibe-debrief:guardrails -->").length - 1, 1, "only one closing marker");
      assert.match(second, /Reuse lib\/b\.js avoid breakout\./);

      // Unknown destination must throw and leave AGENTS.md untouched.
      assert.throws(
        () => saveGuardrailRule(workspace.root, { anchorPath: "lib/c.js", anchorSymbol: "z", rule: "r" }, "bogus"),
        /Unknown guardrail destination/i
      );
      assert.equal(readFileSync(agentsFile, "utf8"), second);
    } finally {
      workspace.cleanup();
    }
  });

  it("records and reads immune tolerance pairs, pruning to 200", () => {
    const workspace = createStateWorkspace();
    try {
      assert.equal(checkImmuneTolerance(workspace.root, "nope"), false);
      recordImmuneTolerance(workspace.root, "pair-1", "intentional duplicate");
      assert.equal(checkImmuneTolerance(workspace.root, "pair-1"), true);
      const stored = JSON.parse(readFileSync(workspace.tolerancePath, "utf8"));
      assert.equal(typeof stored.pairs["pair-1"].atMs, "number");
      assert.equal(stored.pairs["pair-1"].whyNote, "intentional duplicate");

      for (let i = 0; i < 205; i++) recordImmuneTolerance(workspace.root, `p${i}`, `n${i}`);
      const pruned = JSON.parse(readFileSync(workspace.tolerancePath, "utf8"));
      assert.equal(Object.keys(pruned.pairs).length, 200, "tolerance must stay bounded at 200 pairs");
      assert.equal(pruned.pairs.p0, undefined, "the oldest pairs must be pruned");
      assert.equal(checkImmuneTolerance(workspace.root, "p204"), true);
    } finally {
      workspace.cleanup();
    }
  });

  it("treats an unreadable tolerance file as an empty pair set and quarantines corrupt bytes", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.tolerancePath, "broken json", "utf8");
      assert.equal(checkImmuneTolerance(workspace.root, "x"), false);
      const zcodeFiles = readdirSync(join(workspace.root, ".zcode"));
      const quarantineFile = zcodeFiles.find((f) => f.startsWith("anti-rot-tolerance.json.corrupt-"));
      assert.ok(quarantineFile, "corrupt tolerance file must be quarantined");
      assert.equal(readFileSync(join(workspace.root, ".zcode", quarantineFile), "utf8"), "broken json");

      recordImmuneTolerance(workspace.root, "fresh", "after corruption");
      assert.equal(checkImmuneTolerance(workspace.root, "fresh"), true);
    } finally {
      workspace.cleanup();
    }
  });

  it("handles a structurally incomplete tolerance file without throwing", () => {
    const workspace = createStateWorkspace();
    try {
      // Case A: empty object {}
      writeFileSync(workspace.tolerancePath, "{}", "utf8");
      assert.equal(checkImmuneTolerance(workspace.root, "p1"), false);
      assert.doesNotThrow(() => recordImmuneTolerance(workspace.root, "p1", "note 1"));
      assert.equal(checkImmuneTolerance(workspace.root, "p1"), true);

      // Case B: wrong-typed pairs (number)
      writeFileSync(workspace.tolerancePath, JSON.stringify({ pairs: 5 }), "utf8");
      assert.equal(checkImmuneTolerance(workspace.root, "p2"), false);
      assert.doesNotThrow(() => recordImmuneTolerance(workspace.root, "p2", "note 2"));
      assert.equal(checkImmuneTolerance(workspace.root, "p2"), true);
    } finally {
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Module purity guard
// ---------------------------------------------------------------------------

describe("anti-rot-engine purity", () => {
  it("never touches stdout or stderr while reading and writing state", () => {
    const workspace = createStateWorkspace({ files: { "a.js": "export const a = 1;\n" } });
    const stdoutChunks = [];
    const stderrChunks = [];
    const originalStdout = process.stdout.write;
    const originalStderr = process.stderr.write;
    process.stdout.write = (chunk) => {
      stdoutChunks.push(String(chunk));
      return true;
    };
    process.stderr.write = (chunk) => {
      stderrChunks.push(String(chunk));
      return true;
    };
    try {
      loadIndexCache(workspace.root);
      seedIndex(workspace, { importGraph: { "a.js": ["b.js"] } });
      recordAttribution(workspace.root, { relPath: "a.js", blobSha: "a".repeat(40), source: "ai" });
      buildHotRing(workspace.root, { touchedFiles: ["a.js"] });
      computeBlastRadius(workspace.root, "b.js");
      loadAtlasState(workspace.root);
      autoClearFog(workspace.root, "a.js", "x");
      computeLitVsFogged(workspace.root, null, { files: ["a.js"] });
      checkGuardrailAnchors(workspace.root);
      recordImmuneTolerance(workspace.root, "p", "n");
      assert.deepEqual(stdoutChunks, [], "stdout must stay reserved for protocol frames");
      assert.deepEqual(stderrChunks, [], "the engine must not log to stderr");
    } finally {
      process.stdout.write = originalStdout;
      process.stderr.write = originalStderr;
      workspace.cleanup();
    }
  });

  it("confines every write to <workspace>/.zcode", () => {
    const workspace = createStateWorkspace();
    const outside = mkdtempSync(join(tmpdir(), "vibe-debrief-outside-"));
    try {
      seedIndex(workspace, {});
      autoClearFog(workspace.root, "a.js", "sha");
      recordImmuneTolerance(workspace.root, "pair", "note");
      const stray = readdirSync(workspace.root).filter((name) => name !== ".zcode");
      assert.deepEqual(stray, [], `state must not leak into the workspace root: ${stray.join(", ")}`);
      assert.deepEqual(readdirSync(outside), [], "nothing may be written outside the workspace");
    } finally {
      rmSync(outside, { recursive: true, force: true });
      workspace.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Atomic write durability & concurrent spawned writers (Story 10.1)
//
// The engine now mirrors scripts/debrief-engine.mjs's atomic contract: unique
// sibling .tmp names, transient EPERM/EACCES rename retries, an EXDEV-only
// direct-write fallback, guaranteed .tmp cleanup in finally, and never an
// unlinkSync of the target file (the old unlink-then-rename "last resort"
// could delete durable state when the final rename failed). The savers accept
// an optional { fs, sleepSync, retryDelaysMs } for deterministic fault
// injection, following tests/atomic-state.test.mjs.
// ---------------------------------------------------------------------------

const SIBLING_TMP_RE = (base) => new RegExp(`^${base}\\.\\d+\\.\\d+-\\d+\\.tmp$`);

function makeFsError(code, message = code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function listTmpFiles(workspace) {
  return readdirSync(join(workspace.root, ".zcode")).filter((name) => name.endsWith(".tmp"));
}

const baseName = (p) => p.split(/[\\/]/).at(-1);

describe("anti-rot-engine atomic writes and concurrency", () => {
  for (const [label, run, pathOf, base] of [
    [
      "saveIndexCache",
      (root) => saveIndexCache(root, { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {}, attributionLedger: [] }),
      INDEX_PATH,
      "vibe-debrief-index\\.json"
    ],
    ["autoClearFog atlas", (root) => autoClearFog(root, "a.js", "sha"), ATLAS_PATH, "vibe-debrief-atlas\\.json"],
    ["recordImmuneTolerance", (root) => recordImmuneTolerance(root, "pair-1", "note"), TOLERANCE_PATH, "anti-rot-tolerance\\.json"]
  ]) {
    it(`creates .zcode itself on a ${label} first write into a bare workspace`, () => {
      const workspace = createTempWorkspace({ prefix: "vibe-debrief-no-zcode-" });
      try {
        if (process.platform === "win32") {
          assert.ok(pathOf(workspace.root).includes("\\"), "win32 state paths must be backslash-joined");
        }
        assert.equal(existsSync(join(workspace.root, ".zcode")), false);
        assert.doesNotThrow(() => run(workspace.root));
        assert.equal(existsSync(pathOf(workspace.root)), true);
        assert.deepEqual(listTmpFiles(workspace), []);
        assert.match(baseName(pathOf(workspace.root)), new RegExp(`^${base}$`));
      } finally {
        workspace.cleanup();
      }
    });
  }

  it("writes each state through a unique sibling .tmp beside the target", () => {
    const workspace = createStateWorkspace();
    try {
      const tempNames = [];
      const renames = [];
      const directTargetWrites = [];
      const fs = {
        writeFileSync(filePath, content, encoding) {
          if (filePath === workspace.indexPath) directTargetWrites.push(filePath);
          tempNames.push(baseName(filePath));
          writeFileSync(filePath, content, encoding);
        },
        renameSync(fromPath, toPath) {
          renames.push({ fromPath, toPath });
          renameSync(fromPath, toPath);
        }
      };
      const payload = { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {}, attributionLedger: [] };
      saveIndexCache(workspace.root, payload, { fs });
      saveIndexCache(workspace.root, payload, { fs });

      assert.equal(tempNames.length, 2);
      assert.equal(new Set(tempNames).size, 2, "rapid sequential saves must not reuse a temp name");
      for (const name of tempNames) {
        assert.match(name, SIBLING_TMP_RE("vibe-debrief-index\\.json"), name);
      }
      assert.deepEqual(directTargetWrites, [], "the target must only be written via rename");
      assert.equal(renames.length, 2);
      for (const rename of renames) {
        assert.ok(rename.fromPath.startsWith(join(workspace.root, ".zcode")), "temp file must sit beside the target");
        assert.equal(rename.toPath, workspace.indexPath);
      }
      assert.deepEqual(renames.map((r) => baseName(r.fromPath)), tempNames);
      assert.deepEqual(listTmpFiles(workspace), []);
    } finally {
      workspace.cleanup();
    }
  });

  for (const transientCode of ["EPERM", "EACCES"]) {
    it(`retries a transient ${transientCode} rename and succeeds atomically`, () => {
      const workspace = createStateWorkspace();
      try {
        let renameAttempts = 0;
        const directTargetWrites = [];
        const targetUnlinks = [];
        const sleptMs = [];
        const fs = {
          writeFileSync(filePath, content, encoding) {
            if (filePath === workspace.indexPath) directTargetWrites.push(filePath);
            writeFileSync(filePath, content, encoding);
          },
          renameSync(fromPath, toPath) {
            renameAttempts += 1;
            if (renameAttempts === 1) throw makeFsError(transientCode);
            renameSync(fromPath, toPath);
          },
          unlinkSync(filePath) {
            if (filePath === workspace.indexPath) targetUnlinks.push(filePath);
            unlinkSync(filePath);
          }
        };
        saveIndexCache(
          workspace.root,
          { version: 1, fingerprints: {}, importGraph: { "a.js": ["b.js"] }, blobShaMap: {}, attributionLedger: [] },
          { fs, retryDelaysMs: [1, 2], sleepSync: (ms) => sleptMs.push(ms) }
        );
        assert.equal(renameAttempts, 2, "one retry must recover the transient lock");
        assert.deepEqual(sleptMs, [1]);
        assert.deepEqual(directTargetWrites, [], "recovery must come from rename, not a direct overwrite");
        assert.deepEqual(targetUnlinks, [], "the target file must never be unlinked");
        assert.deepEqual(workspace.readIndex().importGraph, { "a.js": ["b.js"] });
        assert.deepEqual(listTmpFiles(workspace), []);
      } finally {
        workspace.cleanup();
      }
    });
  }

  for (const persistentCode of ["EPERM", "EACCES"]) {
    it(`preserves the prior index byte-for-byte when renameSync fails persistently with ${persistentCode}`, () => {
      const workspace = createStateWorkspace();
      try {
        seedIndex(workspace, { importGraph: { "seed.js": ["dep.js"] } });
        const priorText = readFileSync(workspace.indexPath, "utf8");
        let renameAttempts = 0;
        const directTargetWrites = [];
        const targetUnlinks = [];
        const sleptMs = [];
        const fs = {
          writeFileSync(filePath, content, encoding) {
            if (filePath === workspace.indexPath) directTargetWrites.push(filePath);
            writeFileSync(filePath, content, encoding);
          },
          renameSync() {
            renameAttempts += 1;
            throw makeFsError(persistentCode);
          },
          unlinkSync(filePath) {
            if (filePath === workspace.indexPath) targetUnlinks.push(filePath);
            unlinkSync(filePath);
          }
        };
        assert.throws(
          () => saveIndexCache(
            workspace.root,
            { version: 1, fingerprints: {}, importGraph: { "changed.js": [] }, blobShaMap: {}, attributionLedger: [] },
            { fs, retryDelaysMs: [1, 2], sleepSync: (ms) => sleptMs.push(ms) }
          ),
          (err) => err.code === persistentCode
        );
        assert.equal(renameAttempts, 3, "initial rename + 2 retries, with no destructive last resort");
        assert.deepEqual(sleptMs, [1, 2]);
        assert.deepEqual(directTargetWrites, [], "no non-atomic overwrite of the target");
        assert.deepEqual(targetUnlinks, [], "the prior file must never be deleted");
        assert.equal(readFileSync(workspace.indexPath, "utf8"), priorText, "prior file preserved byte-for-byte");
        assert.deepEqual(listTmpFiles(workspace), []);
      } finally {
        workspace.cleanup();
      }
    });

    it(`preserves the prior atlas (and .bak) when renameSync fails persistently with ${persistentCode}`, () => {
      const workspace = createStateWorkspace();
      try {
        autoClearFog(workspace.root, "seed.js", "seed-sha");
        const priorText = readFileSync(workspace.atlasPath, "utf8");
        const priorBakText = readFileSync(workspace.atlasPath + ".bak", "utf8");
        let renameAttempts = 0;
        const directTargetWrites = [];
        const targetUnlinks = [];
        const bakWrites = [];
        const fs = {
          writeFileSync(filePath, content, encoding) {
            if (filePath === workspace.atlasPath || filePath === workspace.atlasPath + ".bak") directTargetWrites.push(filePath);
            if (baseName(filePath).startsWith("vibe-debrief-atlas.json.bak.")) bakWrites.push(filePath);
            writeFileSync(filePath, content, encoding);
          },
          renameSync() {
            renameAttempts += 1;
            throw makeFsError(persistentCode);
          },
          unlinkSync(filePath) {
            if (filePath === workspace.atlasPath || filePath === workspace.atlasPath + ".bak") targetUnlinks.push(filePath);
            unlinkSync(filePath);
          }
        };
        const atlas = loadAtlasState(workspace.root);
        atlas.litFiles["changed.js"] = { blobSha: "new-sha", litAtMs: 1, inspectedSymbols: [], aiChurnSinceLit: 0 };
        assert.throws(
          () => saveAtlasState(workspace.root, atlas, { fs, retryDelaysMs: [1, 2], sleepSync: () => {} }),
          (err) => err.code === persistentCode
        );
        assert.equal(renameAttempts, 3, "the main write throws before the .bak copy is attempted");
        assert.deepEqual(bakWrites, [], "main write failure must throw before .bak is touched");
        assert.deepEqual(directTargetWrites, []);
        assert.deepEqual(targetUnlinks, []);
        assert.equal(readFileSync(workspace.atlasPath, "utf8"), priorText, "prior atlas preserved byte-for-byte");
        assert.equal(readFileSync(workspace.atlasPath + ".bak", "utf8"), priorBakText, "prior .bak preserved byte-for-byte");
        assert.deepEqual(listTmpFiles(workspace), []);
      } finally {
        workspace.cleanup();
      }
    });

    it(`preserves the prior tolerance file when renameSync fails persistently with ${persistentCode}`, () => {
      const workspace = createStateWorkspace();
      try {
        recordImmuneTolerance(workspace.root, "seed-pair", "seed note");
        const priorText = readFileSync(workspace.tolerancePath, "utf8");
        let renameAttempts = 0;
        const directTargetWrites = [];
        const targetUnlinks = [];
        const fs = {
          writeFileSync(filePath, content, encoding) {
            if (filePath === workspace.tolerancePath) directTargetWrites.push(filePath);
            writeFileSync(filePath, content, encoding);
          },
          renameSync() {
            renameAttempts += 1;
            throw makeFsError(persistentCode);
          },
          unlinkSync(filePath) {
            if (filePath === workspace.tolerancePath) targetUnlinks.push(filePath);
            unlinkSync(filePath);
          }
        };
        assert.throws(
          () => recordImmuneTolerance(workspace.root, "changed-pair", "changed note", { fs, retryDelaysMs: [1, 2], sleepSync: () => {} }),
          (err) => err.code === persistentCode
        );
        assert.equal(renameAttempts, 3);
        assert.deepEqual(directTargetWrites, []);
        assert.deepEqual(targetUnlinks, []);
        assert.equal(readFileSync(workspace.tolerancePath, "utf8"), priorText, "prior tolerance file preserved byte-for-byte");
        assert.deepEqual(listTmpFiles(workspace), []);
      } finally {
        workspace.cleanup();
      }
    });
  }

  it("falls back to one direct write only on EXDEV and cleans up the temp file", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "seed.js": [] } });
      let renameAttempts = 0;
      const directTargetWrites = [];
      const targetUnlinks = [];
      const sleptMs = [];
      const fs = {
        writeFileSync(filePath, content, encoding) {
          if (filePath === workspace.indexPath) directTargetWrites.push(filePath);
          writeFileSync(filePath, content, encoding);
        },
        renameSync() {
          renameAttempts += 1;
          throw makeFsError("EXDEV");
        },
        unlinkSync(filePath) {
          if (filePath === workspace.indexPath) targetUnlinks.push(filePath);
          unlinkSync(filePath);
        }
      };
      saveIndexCache(
        workspace.root,
        { version: 1, fingerprints: {}, importGraph: { "cross-device.js": [] }, blobShaMap: {}, attributionLedger: [] },
        { fs, retryDelaysMs: [1, 2], sleepSync: (ms) => sleptMs.push(ms) }
      );
      assert.equal(renameAttempts, 1, "EXDEV must not be retried");
      assert.deepEqual(sleptMs, [], "no retry sleeps on EXDEV");
      assert.deepEqual(directTargetWrites, [workspace.indexPath], "exactly one direct fallback write");
      assert.deepEqual(targetUnlinks, [], "the temp file is cleaned up, never the target");
      assert.deepEqual(workspace.readIndex().importGraph, { "cross-device.js": [] }, "fallback content is persisted");
      assert.deepEqual(listTmpFiles(workspace), []);
    } finally {
      workspace.cleanup();
    }
  });

  it("removes a partially written temp file when writeFileSync dies mid-write (ENOSPC)", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "seed.js": [] } });
      const priorText = readFileSync(workspace.indexPath, "utf8");
      const tempWrites = [];
      const unlinks = [];
      const renameCalls = [];
      const fs = {
        writeFileSync(filePath) {
          tempWrites.push(filePath);
          writeFileSync(filePath, "{ \"partial\"", "utf8"); // real partial bytes on disk
          throw makeFsError("ENOSPC");
        },
        renameSync(fromPath, toPath) {
          renameCalls.push({ fromPath, toPath });
          throw makeFsError("EIO", "rename must never be reached");
        },
        unlinkSync(filePath) {
          unlinks.push(filePath);
          unlinkSync(filePath);
        }
      };
      assert.throws(
        () => saveIndexCache(
          workspace.root,
          { version: 1, fingerprints: {}, importGraph: { "changed.js": [] }, blobShaMap: {}, attributionLedger: [] },
          { fs, retryDelaysMs: [1, 2] }
        ),
        (err) => err.code === "ENOSPC"
      );
      assert.deepEqual(renameCalls, [], "a fatal temp-write failure must not reach rename");
      assert.deepEqual(unlinks, tempWrites, "finally must remove the temp file even after writeFileSync threw");
      assert.equal(readFileSync(workspace.indexPath, "utf8"), priorText, "prior file untouched");
      assert.deepEqual(listTmpFiles(workspace), []);
    } finally {
      workspace.cleanup();
    }
  });

  it("preserves the prior file when renameSync fails fatally with EIO", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: { "seed.js": [] } });
      const priorText = readFileSync(workspace.indexPath, "utf8");
      let renameAttempts = 0;
      const sleptMs = [];
      const targetUnlinks = [];
      const fs = {
        writeFileSync(filePath, content, encoding) {
          writeFileSync(filePath, content, encoding);
        },
        renameSync() {
          renameAttempts += 1;
          throw makeFsError("EIO");
        },
        unlinkSync(filePath) {
          if (filePath === workspace.indexPath) targetUnlinks.push(filePath);
          unlinkSync(filePath);
        }
      };
      assert.throws(
        () => saveIndexCache(
          workspace.root,
          { version: 1, fingerprints: {}, importGraph: { "changed.js": [] }, blobShaMap: {}, attributionLedger: [] },
          { fs, retryDelaysMs: [1, 2], sleepSync: (ms) => sleptMs.push(ms) }
        ),
        (err) => err.code === "EIO"
      );
      assert.equal(renameAttempts, 1, "EIO is neither transient nor an EXDEV fallback");
      assert.deepEqual(sleptMs, [], "no retry sleeps on a fatal rename error");
      assert.deepEqual(targetUnlinks, [], "the prior file must never be deleted");
      assert.equal(readFileSync(workspace.indexPath, "utf8"), priorText);
      assert.deepEqual(listTmpFiles(workspace), []);
    } finally {
      workspace.cleanup();
    }
  });

  // Child worker code is joined without any line starting with an `import`
  // statement, so tests/debrief-engine.test.mjs's line-anchored zero-dependency
  // guard (GUARD_FROM_RE / GUARD_SIDE_EFFECT_RE) cannot mistake it for a real
  // external import of this suite.
  const CHILD_WRITER_CODE = [
    "const root = process.env.ANTI_ROT_WS_ROOT;",
    "void (async () => {",
    "  const engine = await import(process.env.ANTI_ROT_ENGINE_URL);",
    "  if (process.env.ANTI_ROT_WORKER_OP === 'recordAttribution') {",
    "    await engine.recordAttribution(root, JSON.parse(process.env.ANTI_ROT_ENTRY_JSON));",
    "  } else {",
    "    await engine.autoClearFog(root, process.env.ANTI_ROT_REL_PATH, process.env.ANTI_ROT_BLOB_SHA);",
    "  }",
    "})().then(() => process.exit(0), (err) => { console.error(String(err && err.stack || err)); process.exit(1); });"
  ].join("\n");

  function spawnWriter(engineUrl, workspace, op, index) {
    return new Promise((resolveChild) => {
      const child = spawn(process.execPath, ["-e", CHILD_WRITER_CODE], {
        env: {
          ...process.env,
          ANTI_ROT_ENGINE_URL: engineUrl,
          ANTI_ROT_WS_ROOT: workspace.root,
          ANTI_ROT_WORKER_OP: op,
          ANTI_ROT_REL_PATH: `src/wave-file-${index}.mjs`,
          ANTI_ROT_BLOB_SHA: `sha-wave-${index}`,
          ANTI_ROT_ENTRY_JSON: JSON.stringify({ relPath: `src/wave-entry-${index}.mjs`, blobSha: hexSha(index), source: "ai" })
        },
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true
      });
      let stderrText = "";
      child.stderr.on("data", (chunk) => { stderrText += chunk; });
      child.on("close", (code) => resolveChild({ op, code, stderrText }));
    });
  }

  it("survives two waves of six concurrent spawned writers with a continuous reader", async () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      autoClearFog(workspace.root, "seed.js", "seed-sha");
      const engineUrl = new URL("../scripts/anti-rot-engine.mjs", import.meta.url).href;

      const parseErrors = [];
      const postCreationEnoent = [];
      const seenOnce = new Set();
      let reading = true;
      const readBoth = () => {
        for (const path of [workspace.indexPath, workspace.atlasPath]) {
          try {
            JSON.parse(readFileSync(path, "utf8"));
            seenOnce.add(path);
          } catch (err) {
            if (err.code === "ENOENT") {
              if (seenOnce.has(path)) postCreationEnoent.push(path);
            } else {
              parseErrors.push(String(err.message));
            }
          }
        }
      };
      const readerLoop = (async () => {
        while (reading) {
          readBoth();
          await new Promise((resolvePause) => setImmediate(resolvePause));
        }
      })();

      const results = [];
      for (let wave = 0; wave < 2; wave++) {
        const writers = [];
        for (let i = 0; i < 3; i++) writers.push(spawnWriter(engineUrl, workspace, "recordAttribution", wave * 3 + i));
        for (let i = 0; i < 3; i++) writers.push(spawnWriter(engineUrl, workspace, "autoClearFog", wave * 3 + i));
        results.push(...await Promise.all(writers));
      }
      reading = false;
      await readerLoop;

      for (const result of results) {
        assert.equal(result.code, 0, `${result.op} writer failed: ${result.stderrText}`);
      }
      assert.equal(seenOnce.size, 2, "the reader must have observed both state files");
      assert.deepEqual(parseErrors, [], "every concurrent read must see complete JSON");
      assert.deepEqual(postCreationEnoent, [], "state files must never disappear once created");

      const index = workspace.readIndex(); // throws if the final file is corrupt
      assert.ok(Array.isArray(index.attributionLedger), "attribution ledger stays a valid array");
      assert.ok(index.attributionLedger.length >= 1, "at least the newest writer's entry persists");
      assert.ok(index.attributionLedger.length <= 500, "ledger stays capped at 500");
      const atlas = loadAtlasState(workspace.root);
      assert.equal(atlas.litFiles["seed.js"]?.blobSha, "seed-sha", "seeded lit entry survives the races");
      assert.ok(Object.keys(atlas.litFiles).length >= 2, "at least one concurrent ratification persisted");
      assert.equal(atlas.provenanceLedger["seed.js"], "human-decided");

      const strays = readdirSync(join(workspace.root, ".zcode"))
        .filter((name) => name.endsWith(".tmp") || name.includes(".corrupt"));
      assert.deepEqual(strays, [], "zero .tmp or .corrupt* files may remain after quiescence");
    } finally {
      workspace.cleanup();
    }
  });
});
