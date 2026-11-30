import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
// anti-rot-engine writes its state under <workspace>/.zcode/. On Windows its
// ensureDir() looks for the last "/" in a backslash-joined path, so the engine
// cannot create that directory itself (see the TODO case below). Every other
// case pre-creates .zcode so it exercises state logic rather than that bug.
// ---------------------------------------------------------------------------

const HEX_SHA = /^[0-9a-f]{40}$/;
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
        "updatedAt",
        "version"
      ]);
      assert.equal(cache.version, 1);
      assert.deepEqual(cache.fingerprints, {});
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

  it("TODO: writes state into a workspace that has no .zcode directory yet", {
    // ensureDir() computes the parent with filePath.lastIndexOf("/"), but the
    // path helpers build .zcode paths with path.join, which yields backslashes
    // on Windows. dir becomes "" and mkdirSync is skipped, so the first write
    // into a fresh workspace throws ENOENT.
    // Review finding: "`ensureDir` finds the parent directory with
    // lastIndexOf(\"/\")" (scripts/anti-rot-engine.mjs:30-33, used at :35-38,
    // path helpers :71-81). Reproduced on win32 with a temp workspace:
    // saveIndexCache(root, {...}) -> "ENOENT: no such file or directory, open
    // '<root>\\\.zcode\\\vibe-debrief-index.json.tmp'".
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-no-zcode-" });
    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      assert.doesNotThrow(() => saveIndexCache(workspace.root, { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {}, attributionLedger: [] }));
      assert.equal(existsSync(INDEX_PATH(workspace.root)), true);
      assert.doesNotThrow(() => recordImmuneTolerance(workspace.root, "pair-1", "note"));
      assert.equal(existsSync(TOLERANCE_PATH(workspace.root)), true);
      assert.doesNotThrow(() => autoClearFog(workspace.root, "a.js", "sha"));
      assert.equal(existsSync(ATLAS_PATH(workspace.root)), true);
    } finally {
      workspace.cleanup();
    }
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
      recordAttribution(workspace.root, { relPath: "src/a.js", blobSha: "sha-a", timestampMs: 11, source: "ai" });
      recordAttribution(workspace.root, { relPath: "src/b.js", blobSha: "sha-b", timestampMs: 12, source: "ide" });
      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 2);
      assert.deepEqual(ledger[0].relPath, "src/a.js");
      assert.equal(ledger[0].blobSha, "sha-a");
      assert.equal(ledger[0].source, "ai");
      assert.equal(ledger[0].timestampMs, 11);
      assert.equal(typeof ledger[0].recordedAt, "number");
      assert.equal(ledger[1].source, "ide");
    } finally {
      workspace.cleanup();
    }
  });

  it("caps the ledger at 500 entries and keeps the newest ones", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      for (let i = 0; i < 503; i++) {
        recordAttribution(workspace.root, { relPath: `f${i}.js`, blobSha: `sha-${i}`, timestampMs: i, source: "ai" });
      }
      const ledger = workspace.readIndex().attributionLedger;
      assert.equal(ledger.length, 500, "the ledger must stay bounded at 500");
      assert.equal(ledger[0].relPath, "f3.js", "the oldest entries must be evicted first");
      assert.equal(ledger.at(-1).relPath, "f502.js");
    } finally {
      workspace.cleanup();
    }
  });

  it("repairs a cache that has no attributionLedger key", () => {
    const workspace = createStateWorkspace();
    try {
      saveIndexCache(workspace.root, { version: 1, fingerprints: {}, importGraph: {}, blobShaMap: {} });
      recordAttribution(workspace.root, { relPath: "n.js", blobSha: "b", source: "ai" });
      assert.deepEqual(workspace.readIndex().attributionLedger.map((e) => e.relPath), ["n.js"]);
    } finally {
      workspace.cleanup();
    }
  });

  it("classifies recorded AI and IDE edits, and defaults unknown edits to human", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      recordAttribution(workspace.root, { relPath: "ai.js", blobSha: "sha-ai", timestampMs: 1, source: "ai" });
      recordAttribution(workspace.root, { relPath: "ide.js", blobSha: "sha-ide", timestampMs: 2, source: "ide" });
      assert.equal(classifyEdit(workspace.root, "ai.js", "sha-ai"), "ai");
      assert.equal(classifyEdit(workspace.root, "ide.js", "sha-ide"), "human");
      assert.equal(classifyEdit(workspace.root, "ai.js", "other-sha"), "human");
      assert.equal(classifyEdit(workspace.root, "never-seen.js", "sha-x"), "human");
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps the ledger readable when writes repeat back-to-back", () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      for (let i = 0; i < 25; i++) {
        recordAttribution(workspace.root, { relPath: `src/f${i}.mjs`, blobSha: `sha-${i}`, source: "ai" });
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

  it("TODO: merges both attributions when two writers interleave their updates", {
    // recordAttribution is an unlocked read-modify-write of one shared file,
    // and atomicWriteJson uses the fixed sibling name filePath + ".tmp", so the
    // later writer overwrites the earlier one. This test replays that exact
    // interleaving (load, load, save, save) instead of racing processes, so it
    // is deterministic rather than timing-dependent.
    // Review finding: "Concurrent post-tool hooks lose ledger entries or fail
    // the write" (scripts/anti-rot-engine.mjs:35-38, 835-847). Contrast:
    // scripts/debrief-engine.mjs buildSiblingTempPath derives a unique tmp name
    // from pid + timestamp + sequence.
    todo: "Requires engine fix from review"
  }, () => {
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

  it("TODO: uses the newest matching ledger entry and honors the timestamp argument", {
    // classifyEdit ignores `timestamp` and calls ledger.find(), which returns
    // the oldest pushed entry. A file reverted to identical content can
    // therefore be attributed to the older source.
    // Review finding: "`classifyEdit` ignores the `timestamp` argument and
    // returns the oldest matching ledger entry"
    // (scripts/anti-rot-engine.mjs:851-866). Reproduced on win32: ledger
    // [ai@t1, ide@t2] for (m.js, same) -> classifyEdit returned "ai".
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {});
      recordAttribution(workspace.root, { relPath: "m.js", blobSha: "same", timestampMs: 1, source: "ai" });
      recordAttribution(workspace.root, { relPath: "m.js", blobSha: "same", timestampMs: 2, source: "ide" });
      assert.equal(classifyEdit(workspace.root, "m.js", "same", 2), "human");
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

  it("TODO: normalizes backslash and absolute paths to the indexed posix key", {
    // buildHotRing seeds the ring with the caller's raw strings and matches
    // them against forward-slash cache keys, so a Windows path never matches
    // and lands in the ring as a second spelling of the same file.
    // Review finding: "Paths are used as raw keys with no normalization"
    // (scripts/anti-rot-engine.mjs:145-176 and scripts/mcp-server.mjs:1206).
    // Reproduced on win32: touchedFiles ["lib\\util.js"] ->
    // files ["lib\\util.js","lib/util.js","lib/other.js"] instead of one key.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, {
        importGraph: { "src/app.js": ["lib/util.js"] },
        blobShaMap: { "lib/util.js": "s1", "lib/other.js": "s2" }
      });
      const ring = buildHotRing(workspace.root, { touchedFiles: [`lib${"\\"}util.js`] });
      assert.deepEqual(ring.files, ["lib/util.js", "src/app.js"]);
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

  it("TODO: compares the same SHA source on both sides of the gate", {
    // checkFreshnessGate reads staged-index SHAs from batchGetBlobShas while
    // litFiles entries are written from getFileBlobSha (working tree). The two
    // semantics disagree, and checkFreshnessGate has no caller at all.
    // Review finding: "Freshness and staleness checks are unreliable"
    // (scripts/anti-rot-engine.mjs:122, scripts/live-repo-engine.mjs:215-233).
    // Reproduced on win32: after an unstaged edit of a tracked file,
    // checkFreshnessGate returned {fresh:true,stale:[]}.
    skip: gitAvailable ? false : "git binary is not available",
    todo: "Requires engine fix from review"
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

  it("TODO: reports a twin pair once, not once per direction", {
    // The scan compares every hot-ring file against every cached file, so
    // A->B and B->A are both pushed before the maxCatches slice.
    // Review finding: "Symmetric pairs are possible"
    // (scripts/anti-rot-engine.mjs:335-340, :364). Reproduced on win32:
    // identical 12-fingerprint files a.js/b.js produced catches for
    // {a.js->b.js} and {b.js->a.js}.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "a.js": TWELVE, "b.js": [...TWELVE] } });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js", "b.js"] });
      assert.equal(catches.length, 1, JSON.stringify(catches));
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: skips pairs that were dismissed through immune tolerance", {
    // checkImmuneTolerance is defined and imported by the MCP server but no
    // call site filters regret catches, so a dismissed pair is flagged again.
    // Review finding: "Tolerance is never consulted"
    // (scripts/anti-rot-engine.mjs:803, detectReuseAndRegrets :324-365).
    todo: "Requires engine fix from review"
  }, () => {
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

  it("TODO: reads fingerprints under the key documented by the cache schema", {
    // The cache comment declares fingerprints as `blobSha -> Fingerprint[]`
    // and getCachedFingerprints looks up by blobSha, while
    // detectReuseAndRegrets indexes cache.fingerprints by relPath.
    // Review finding: "the lookup key contradicts the schema"
    // (scripts/anti-rot-engine.mjs:94, :115, :336).
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { fingerprints: { "sha-a": TWELVE, "sha-b": [...TWELVE] }, blobShaMap: { "a.js": "sha-a", "b.js": "sha-b" } });
      const catches = detectReuseAndRegrets(workspace.root, { files: ["a.js"] });
      assert.equal(catches.length, 1, "a blobSha-keyed cache must still produce catches");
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

  it("TODO: honors an explicitly supplied import graph", {
    // `graph` resolves from the argument, but the reverse-edge loop is guarded
    // by `if (!importGraph)`, so a supplied graph always yields fanIn 0.
    // Review finding: "`computeBlastRadius` builds reverse edges only when
    // `importGraph` is NOT passed" (scripts/anti-rot-engine.mjs:377-414).
    // Reproduced on win32: computeBlastRadius(root, "lib/a.js",
    // {"x/b.js":["lib/a.js"],"y/c.js":["lib/a.js"]}) ->
    // {fanIn:0,crossModule:0,repoWide:false,contourRings:1}.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      seedIndex(workspace, { importGraph: {} });
      const radius = computeBlastRadius(workspace.root, "lib/a.js", {
        "x/b.js": ["lib/a.js"],
        "y/c.js": ["lib/a.js"]
      });
      assert.equal(radius.fanIn, 2, JSON.stringify(radius));
      assert.equal(radius.crossModule, 2);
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

  it("TODO: does not call ungrounded code Human-Decided on short prompt tokens", {
    // groundingRatio counts a substring hit per prompt token and divides by
    // max(totalAdditions/10, 1), so a handful of one- or two-letter tokens
    // clears the 1.0 gate for any AI-written hunk.
    // Review finding: "Provenance is easy to misclassify as human-decided"
    // (scripts/anti-rot-engine.mjs:442-447). Confirmed by computing the ratio:
    // 24 added chars with 12 single-letter tokens -> ratio 5.0 >= 1.0.
    todo: "Requires engine fix from review"
  }, () => {
    const added = "const abc = 1;\nconst def = 2;\n";
    const promptTokens = ["c", "o", "n", "s", "t", "a", "b", "d", "e", "f", "=", "1"];
    assert.equal(classifyProvenance("src/a.js", [{ added }], promptTokens, []), "ai-proposed");
  });

  it("TODO: recognizes human markers in hash-comment languages", {
    // The marker regex only matches `//` comments, so a Python/Ruby/Shell
    // `# intentionally` note never earns Human-Decided status.
    // Review finding: "The human-marker regex only matches `//` comments"
    // (scripts/anti-rot-engine.mjs:451). Reproduced: classifyProvenance with
    // "# intentionally kept" returned "ai-proposed".
    todo: "Requires engine fix from review"
  }, () => {
    assert.equal(classifyProvenance("tools/x.py", [{ added: "# intentionally keep this fallback" }], [], []), "human-decided");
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

  it("TODO: never calls a Node built-in a new dependency", {
    // The import regex has no built-in or `node:` exclusion, so
    // require('crypto') / from 'os' are reported as invented dependencies.
    // Review finding: "node built-ins are flagged as new dependencies"
    // (scripts/anti-rot-engine.mjs:497-503). Confirmed by the regex: 'crypto'
    // satisfies [^@][a-z][a-z0-9._-]{3,}.
    todo: "Requires engine fix from review"
  }, () => {
    assert.deepEqual(detectBigFiveAiGuesses([{ added: "const fs = require('crypto');" }]).filter((g) => g.type === "new-dependency"), []);
  });

  it("TODO: catches short and scoped package names", {
    // The capture class requires 5+ characters and forbids a leading '@', so
    // 'zod' and '@scope/pkg' are silently missed.
    // Review finding: "short or scoped packages are missed"
    // (scripts/anti-rot-engine.mjs:497).
    todo: "Requires engine fix from review"
  }, () => {
    const short = detectBigFiveAiGuesses([{ added: "import { z } from 'zod';" }]);
    assert.ok(short.some((g) => g.type === "new-dependency" && g.value === "zod"), JSON.stringify(short));
    const scoped = detectBigFiveAiGuesses([{ added: "import { thing } from '@acme/thing';" }]);
    assert.ok(scoped.some((g) => g.type === "new-dependency"), JSON.stringify(scoped));
  });

  it("TODO: does not flag a plain read of an authorization header", {
    // secRe includes the bare word `authorization`, so any added line that
    // merely reads the header becomes a security-relaxation guess.
    // Review finding: "any read of an authorization header is flagged as a
    // security relaxation" (scripts/anti-rot-engine.mjs:515-519). Reproduced:
    // "if (req.headers.authorization) {}" produced
    // {type:"security-relaxation",value:"authorization"}.
    todo: "Requires engine fix from review"
  }, () => {
    const guesses = detectBigFiveAiGuesses([{ added: "const header = req.headers.authorization;" }]);
    assert.deepEqual(guesses.filter((g) => g.type === "security-relaxation"), [], JSON.stringify(guesses));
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

  it("falls back to the default atlas when the stored file is not JSON", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "}{ nope", "utf8");
      const atlas = loadAtlasState(workspace.root);
      assert.deepEqual(atlas.litFiles, {});
      assert.deepEqual(atlas.activeGuardrails, []);
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: merges a structurally incomplete atlas with the defaults", {
    // atomicReadJson returns the parsed value as-is, so a truncated-but-valid
    // file like {} survives, and the next mutator throws while writing state.
    // Review finding: "Corrupt or partial state files are not merged with
    // defaults" (scripts/anti-rot-engine.mjs:58-65, :683-692, :600-633).
    // Reproduced on win32: autoClearFog -> "TypeError: Cannot set properties
    // of undefined (setting 'y.js')"; updateFogLedger -> "TypeError: Cannot
    // read properties of undefined (reading 'z.js')".
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.atlasPath, "{}", "utf8");
      assert.doesNotThrow(() => autoClearFog(workspace.root, "y.js", "sha-y"));
      assert.doesNotThrow(() => updateFogLedger(workspace.root, [{ relPath: "z.js", blobSha: "sha-z", source: "ai" }]));
      assert.equal(loadAtlasState(workspace.root).litFiles["y.js"].blobSha, "sha-y");
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: keeps durable atlas data when the stored file is unparseable", {
    // A corrupt read yields the default object, and the next mutator's save
    // overwrites the file with those defaults, wiping litFiles,
    // provenanceLedger and activeGuardrails.
    // Review finding: "unparseable JSON silently resets durable atlas state on
    // the next save" (scripts/anti-rot-engine.mjs:58-65, :683-692).
    todo: "Requires engine fix from review"
  }, () => {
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
      writeFileSync(workspace.atlasPath, durable.slice(0, 40), "utf8"); // truncate -> invalid JSON
      autoClearFog(workspace.root, "new.js", "sha-new");
      const atlas = loadAtlasState(workspace.root);
      assert.equal(atlas.litFiles["keep.js"]?.blobSha, "sha-keep", "prior lit entries must survive");
      assert.equal(atlas.activeGuardrails.length, 1, "prior guardrails must survive");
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

  it("TODO: never marks a file that cannot be hashed as Lit", {
    // computeLitVsFogged compares getFileBlobSha(...) === litEntry.blobSha.
    // For a deleted or unreadable file both sides are null, so the file stays
    // lit forever. ratify stores that null (mcp-server.mjs:1266-1267).
    // Review finding: "For a nonexistent file, null === null is true, so it is
    // reported lit forever" (scripts/anti-rot-engine.mjs:641-660, :683-693).
    // Reproduced on win32: litFiles {"ghost.js":{blobSha:null}} ->
    // computeLitVsFogged returned lit:["ghost.js"].
    todo: "Requires engine fix from review"
  }, () => {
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

  it("falls back to placeholder anchors when a catch has no files", () => {
    const rule = synthesizeGuardrailRule({});
    assert.equal(rule.anchorPath, "unknown");
    assert.equal(rule.anchorSymbol, "helper");
    assert.match(rule.rule, /anchored: helper@unknown/);
  });

  it("deduplicates by anchor and caps active rules at twelve", () => {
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

  it("TODO: tolerates a stored rule that has no anchorPath", {
    // saveGuardrailRule stores any object, and checkGuardrailAnchors then
    // calls getFileBlobSha(root, undefined), where resolve() throws
    // ERR_INVALID_ARG_TYPE and breaks the whole atlas scan.
    // Review finding: "save-guardrail accepts an unvalidated guardrailRule
    // object" (scripts/mcp-server.mjs:1278-1282,
    // scripts/anti-rot-engine.mjs:742-757, :775-777). Reproduced on win32:
    // saveGuardrailRule(root, {}) then checkGuardrailAnchors(root) ->
    // 'TypeError [ERR_INVALID_ARG_TYPE]: The "paths[1]" argument must be of
    // type string. Received undefined'.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      saveGuardrailRule(workspace.root, { rule: "no anchor at all" }, "memory");
      assert.doesNotThrow(() => checkGuardrailAnchors(workspace.root));
    } finally {
      workspace.cleanup();
    }
  });

  it("TODO: honors the destination argument instead of always writing the atlas", {
    // saveGuardrailRule never reads `destination`; it only writes the atlas
    // JSON, while the tool schema advertises an AGENTS.md managed block.
    // Review finding: "`destination` is neither validated nor honored"
    // (scripts/mcp-server.mjs:1279-1282, scripts/anti-rot-engine.mjs:742-757).
    // Reproduced on win32: destination "agents" reported status "saved" and no
    // AGENTS.md appeared in the workspace.
    todo: "Requires engine fix from review"
  }, () => {
    const workspace = createStateWorkspace();
    try {
      saveGuardrailRule(
        workspace.root,
        { anchorPath: "lib/a.js", anchorSymbol: "x", rule: "Reuse lib/a.js helper." },
        "agents"
      );
      assert.equal(existsSync(join(workspace.root, "AGENTS.md")), true, "destination agents must write AGENTS.md");
      assert.match(readFileSync(join(workspace.root, "AGENTS.md"), "utf8"), /Reuse lib\/a\.js helper\./);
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

  it("treats an unreadable tolerance file as an empty pair set", () => {
    const workspace = createStateWorkspace();
    try {
      writeFileSync(workspace.tolerancePath, "broken json", "utf8");
      assert.equal(checkImmuneTolerance(workspace.root, "x"), false);
      recordImmuneTolerance(workspace.root, "fresh", "after corruption");
      assert.equal(checkImmuneTolerance(workspace.root, "fresh"), true);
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
      recordAttribution(workspace.root, { relPath: "a.js", blobSha: "x", source: "ai" });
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
