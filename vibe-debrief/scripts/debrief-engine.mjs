import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import {
  captureFreshnessLock,
  assessFreshnessLocks,
  buildChangeTimeline,
  classifyProjectType,
  deriveRepoStructure,
  extractFileSymbols,
  getGitPatchHunks,
  getGitStatus,
  readLiveFile,
  resolveWorkspacePath,
  scanImportGraph
} from "./live-repo-engine.mjs";

export const PERSONAS = [
  {
    id: "vibe-mentor",
    name: "Vibe Mentor",
    badge: "🧑‍💻 Vibe-Coder Buddy",
    tagline: "Pragmatic dev friend juggling multiple vibe-coded projects — zero academic fluff, high ROI perspective.",
    analogyPrefix: "Think of your app like a fast-moving indie studio:"
  },
  {
    id: "visual-mapper",
    name: "Visual Mapper",
    badge: "🎨 Visual Thinker",
    tagline: "Explains through spatial boxes, cause-effect pipelines, and concrete before/after mental pictures.",
    analogyPrefix: "Picture this as a visual pipeline on a whiteboard:"
  },
  {
    id: "indie-founder",
    name: "Indie Founder",
    badge: "⚡ Ship & Scale",
    tagline: "Focuses on what was broken or needed, why this fix/feature is the fastest safe path, and product impact.",
    analogyPrefix: "From a product builder's perspective:"
  },
  {
    id: "eli5-storyteller",
    name: "Pure ELI5",
    badge: "🧸 Everyday Analogy",
    tagline: "Explains complex code mechanics using simple real-world stories anyone can grasp in 10 seconds.",
    analogyPrefix: "Imagine a busy coffee shop kitchen:"
  }
];

function getStateFilePath(workspaceRoot) {
  return join(workspaceRoot, ".zcode", "vibe-debrief-state.json");
}

export const RHYTHM_THRESHOLDS = Object.freeze({
  milestoneMinFiles: 3,
  coldStartGapMs: 24 * 60 * 60 * 1000,
  maxResumeCommits: 5,
  maxSignalTouchedFiles: 15
});

export const STATE_COLLECTION_LIMITS = Object.freeze({
  history: 15,
  sideChannelHistory: 15,
  recentTouchedFiles: 15,
  confirmedLessons: 50,
  mutedStudyConcepts: 50,
  rhythmTouchedFiles: RHYTHM_THRESHOLDS.maxSignalTouchedFiles,
  resumeRecapCommits: RHYTHM_THRESHOLDS.maxResumeCommits
});

export function normalizeMutedStudyConcepts(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 128);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= STATE_COLLECTION_LIMITS.mutedStudyConcepts) break;
  }
  return out;
}

export function normalizeIsoTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function createDefaultRhythmState() {
  return {
    mode: "quiet",
    activeSignal: null,
    lastMilestoneTurn: null,
    lastColdStartAt: null,
    lastInspectedSignalId: null,
    lastInspectedAt: null
  };
}

function normalizeRhythmSignal(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const kind = raw.kind === "milestone" || raw.kind === "cold-start" ? raw.kind : null;
  if (!kind) return null;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `${kind}-signal`;
  const createdAt = normalizeIsoTimestamp(raw.createdAt) || new Date(0).toISOString();

  if (kind === "milestone") {
    const rawFiles = Array.isArray(raw.touchedFiles) ? raw.touchedFiles : [];
    const seen = new Set();
    const touchedFiles = [];
    for (const item of rawFiles) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      touchedFiles.push(trimmed);
      if (touchedFiles.length >= STATE_COLLECTION_LIMITS.rhythmTouchedFiles) break;
    }
    const fileCount =
      typeof raw.fileCount === "number" && Number.isFinite(raw.fileCount) && raw.fileCount >= 0
        ? Math.floor(raw.fileCount)
        : touchedFiles.length;
    const turnCount =
      typeof raw.turnCount === "number" && Number.isFinite(raw.turnCount)
        ? Math.floor(raw.turnCount)
        : null;
    return {
      id,
      kind: "milestone",
      createdAt,
      turnCount,
      fileCount,
      touchedFiles,
      scopeSummary: typeof raw.scopeSummary === "string" ? raw.scopeSummary.trim() : "",
      headline: typeof raw.headline === "string" ? raw.headline.trim() : ""
    };
  }

  return {
    id,
    kind: "cold-start",
    createdAt,
    since: normalizeIsoTimestamp(raw.since),
    gapMs:
      typeof raw.gapMs === "number" && Number.isFinite(raw.gapMs) && raw.gapMs >= 0
        ? Math.floor(raw.gapMs)
        : 0,
    commitCount:
      typeof raw.commitCount === "number" && Number.isFinite(raw.commitCount) && raw.commitCount >= 0
        ? Math.floor(raw.commitCount)
        : 0,
    headline: typeof raw.headline === "string" ? raw.headline.trim() : "",
    summary: typeof raw.summary === "string" ? raw.summary.trim() : ""
  };
}

export function normalizeRhythmState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createDefaultRhythmState();
  }
  const activeSignal = normalizeRhythmSignal(raw.activeSignal);
  const mode = activeSignal ? activeSignal.kind : "quiet";
  return {
    mode,
    activeSignal,
    lastMilestoneTurn:
      typeof raw.lastMilestoneTurn === "number" && Number.isFinite(raw.lastMilestoneTurn)
        ? Math.floor(raw.lastMilestoneTurn)
        : null,
    lastColdStartAt: normalizeIsoTimestamp(raw.lastColdStartAt),
    lastInspectedSignalId:
      typeof raw.lastInspectedSignalId === "string" && raw.lastInspectedSignalId.trim()
        ? raw.lastInspectedSignalId.trim()
        : null,
    lastInspectedAt: normalizeIsoTimestamp(raw.lastInspectedAt)
  };
}

export function normalizeResumeRecap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const headline = typeof raw.headline === "string" ? raw.headline.trim() : "";
  const summary = typeof raw.summary === "string" ? raw.summary.trim() : "";
  const since = normalizeIsoTimestamp(raw.since);
  const generatedAt = normalizeIsoTimestamp(raw.generatedAt);
  const rawCommits = Array.isArray(raw.commits) ? raw.commits : [];
  const commits = [];
  for (const item of rawCommits) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const hash = typeof item.hash === "string" ? item.hash.trim() : "";
    const shortHashRaw = typeof item.shortHash === "string" ? item.shortHash.trim() : "";
    const shortHash = (shortHashRaw || hash).slice(0, 7);
    const subject = typeof item.subject === "string" ? item.subject.trim() : "";
    if (!hash && !shortHash && !subject) continue;
    const date =
      normalizeIsoTimestamp(item.date) ||
      (typeof item.date === "string" && item.date.trim() ? item.date.trim() : null);
    const normalizedCommit = {
      ...(hash ? { hash } : {}),
      shortHash,
      subject: subject || "Updated workspace files",
      ...(date ? { date } : {})
    };
    commits.push(normalizedCommit);
    if (commits.length >= STATE_COLLECTION_LIMITS.resumeRecapCommits) break;
  }
  if (!headline && !summary && commits.length === 0) return null;
  const out = {};
  if (headline) out.headline = headline;
  if (summary) out.summary = summary;
  if (since) out.since = since;
  if (generatedAt) out.generatedAt = generatedAt;
  if (typeof raw.commitCount === "number" && Number.isFinite(raw.commitCount)) {
    out.commitCount = Math.max(commits.length, Math.floor(raw.commitCount));
  }
  out.commits = commits;
  return out;
}

/**
 * Enforce the documented collection caps at the persistence boundary.
 * history and confirmedLessons are newest-first, so keep the head.
 * recentTouchedFiles is append-ordered, so keep the tail.
 * Non-array values are treated as empty so corrupt state degrades cleanly.
 */
function boundStateCollections(state) {
  const history = Array.isArray(state.history) ? state.history : [];
  const recentTouchedFiles = Array.isArray(state.recentTouchedFiles)
    ? state.recentTouchedFiles
    : [];
  const confirmedLessons = Array.isArray(state.confirmedLessons)
    ? state.confirmedLessons
    : [];
  return {
    ...state,
    history: history.slice(0, STATE_COLLECTION_LIMITS.history),
    sideChannelHistory: normalizeSideChannelHistory(state.sideChannelHistory),
    recentTouchedFiles: recentTouchedFiles.slice(-STATE_COLLECTION_LIMITS.recentTouchedFiles),
    confirmedLessons: confirmedLessons.slice(0, STATE_COLLECTION_LIMITS.confirmedLessons),
    mutedStudyConcepts: normalizeMutedStudyConcepts(state.mutedStudyConcepts),
    lastSessionAt: normalizeIsoTimestamp(state.lastSessionAt),
    rhythm: normalizeRhythmState(state.rhythm),
    resumeRecap: normalizeResumeRecap(state.resumeRecap),
    studyGuide: state.studyGuide && typeof state.studyGuide === "object" && !Array.isArray(state.studyGuide)
      ? state.studyGuide
      : null
  };
}

/**
 * Resolve the ZCode home directory. Tests set ZCODE_HOME_DIR to a temp folder so
 * memory and model-discovery reads never touch the developer's live ~/.zcode.
 * The override is read per call, so concurrent test files stay isolated.
 */
function getZCodeHomeDir() {
  const override = String(process.env.ZCODE_HOME_DIR || "").trim();
  return override || homedir();
}

export function loadPersistedState(workspaceRoot) {
  const path = getStateFilePath(workspaceRoot);
  try {
    if (!existsSync(path)) {
      return createDefaultState(workspaceRoot);
    }
    const raw = JSON.parse(readFileSync(path, "utf8"));
    const merged = {
      ...createDefaultState(workspaceRoot),
      ...raw
    };
    if (merged.currentDebrief) {
      merged.currentDebrief = ensureDebriefEnriched(merged.currentDebrief, merged);
    }
    return boundStateCollections(merged);
  } catch {
    return createDefaultState(workspaceRoot);
  }
}

let stateWriteSeq = 0;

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
  stateWriteSeq = (stateWriteSeq + 1) % 1_000_000_000;
  return join(
    dirname(targetPath),
    `vibe-debrief-state.${process.pid}.${Date.now()}-${stateWriteSeq}.tmp`
  );
}

const DEFAULT_STATE_FS_OPS = Object.freeze({
  mkdirSync,
  writeFileSync,
  renameSync,
  unlinkSync
});

function isWindowsTransientRenameError(error) {
  return error?.code === "EPERM" || error?.code === "EACCES";
}

function isRenameFallbackError(error) {
  return error?.code === "EXDEV";
}

/**
 * Write serialized state JSON to a uniquely named sibling temp file and
 * atomically replace targetPath via renameSync. Retries transient Windows
 * EPERM/EACCES locks briefly, falls back to direct write only on EXDEV,
 * preserves prior state on persistent EPERM/EACCES instead of tearing via
 * non-atomic overwrite, and always removes the temp file when rename does not
 * complete.
 */
function atomicWriteStateFileSync(targetPath, serialized, options = {}) {
  const fsOps = { ...DEFAULT_STATE_FS_OPS, ...(options.fs || {}) };
  const sleepFn = typeof options.sleepSync === "function" ? options.sleepSync : sleepSyncMs;
  const retryDelaysMs = Array.isArray(options.retryDelaysMs)
    ? options.retryDelaysMs
    : [2, 5, 10, 15, 25, 40];
  const tempPath = buildSiblingTempPath(targetPath);
  let renamed = false;

  try {
    fsOps.mkdirSync(dirname(targetPath), { recursive: true });
    fsOps.writeFileSync(tempPath, serialized, "utf8");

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
            if (!isWindowsTransientRenameError(retryErr)) {
              break;
            }
          }
        }
      }

      if (!renamed) {
        if (isRenameFallbackError(renameErr)) {
          fsOps.writeFileSync(targetPath, serialized, "utf8");
        } else {
          throw renameErr;
        }
      }
    }
  } finally {
    if (!renamed) {
      try {
        fsOps.unlinkSync(tempPath);
      } catch {
        // ignore cleanup errors if temp file was never created or already removed
      }
    }
  }
}

export function savePersistedState(workspaceRoot, patch, options = {}) {
  const path = getStateFilePath(workspaceRoot);
  const current = loadPersistedState(workspaceRoot);
  const next = boundStateCollections({
    ...current,
    ...patch,
    updatedAt: new Date().toISOString()
  });
  try {
    atomicWriteStateFileSync(path, JSON.stringify(next, null, 2), options);
  } catch {
    // ignore read-only workspace errors
  }
  return next;
}

function createDefaultState(workspaceRoot) {
  const projectName = basename(workspaceRoot || process.cwd());
  return {
    projectName,
    workspaceRoot,
    activePersona: "vibe-mentor",
    ste100Enabled: true,
    language: "en",
    preferredModel: "auto-cheapest",
    themePreference: "auto",
    turnCount: 0,
    lastUserPrompt: "",
    lastAssistantMessage: "",
    recentTouchedFiles: [],
    lastCommandExitZero: null,
    lastCommandSummary: "",
    currentDebrief: createWelcomeDebrief(projectName, "vibe-mentor"),
    history: [],
    sideChannelHistory: [],
    confirmedLessons: [],
    mutedStudyConcepts: [],
    lastSessionAt: null,
    rhythm: createDefaultRhythmState(),
    resumeRecap: null,
    studyGuide: null,
    updatedAt: new Date().toISOString()
  };
}

export function createWelcomeDebrief(projectName, personaId) {
  const base = {
    id: "welcome-debrief",
    createdAt: new Date().toISOString(),
    responseType: "implementation",
    persona: personaId || "vibe-mentor",
    tldrHeadline: `VibeCompass turns changes in ${projectName} into plain summaries, live diagrams, and verified checks.`,
    realWorldAnalogy:
      "Think of this panel as your cockpit dashboard: you see the route diagram, check what is verified vs. uncertain, and save key lessons to memory.",
    visualFlow: [
      { step: "1", icon: "💬", title: "Your Prompt", subtitle: "Bug or Feature Goal", status: "done" },
      { step: "2", icon: "⚙️", title: "AI Action", subtitle: "Edits & Checks", status: "done" },
      { step: "3", icon: "🗺️", title: "Diagram & Clarity", subtitle: "Plain + Audit", status: "active" },
      { step: "4", icon: "🧠", title: "ZCode Memory", subtitle: "Save Confirmed Rules", status: "pending" }
    ],
    diagram: {
      diagramType: "architecture",
      title: "Comprehension Pipeline at the Reading Boundary",
      nodes: [
        { id: "n1", label: "Your Prompt", sublabel: "Bug or Feature", role: "Input", file: "", risk: "low", status: "done" },
        { id: "n2", label: "Coding Agent", sublabel: "Reasons freely", role: "Core Logic / Service", file: "", risk: "medium", status: "done" },
        { id: "n3", label: "Flow Diagram", sublabel: "Clarity + Proof", role: "Visual UI / View", file: "", risk: "low", status: "active" },
        { id: "n4", label: "ZCode Memory", sublabel: "Confirmed Lessons", role: "State / ViewModel", file: "MEMORY.md", risk: "low", status: "pending" }
      ],
      edges: [
        { from: "n1", to: "n2", stepNumber: 1, label: "Execute task", risk: "low" },
        { from: "n2", to: "n3", stepNumber: 2, label: "Simplify & diagram", risk: "medium" },
        { from: "n3", to: "n4", stepNumber: 3, label: "Confirm rule", risk: "low" }
      ]
    },
    bugReport: {
      cause:
        "When you share an error, this card strips stack-trace noise and states the exact root cause in active plain English.",
      plan:
        "Shows the targeted fix strategy before you inspect exact file changes.",
      succeeded: "yes",
      successSummary:
        "Shows whether the fix succeeded (Verified, Partial, or Needs Fix) backed by actual command and file checks.",
      consequences:
        "Lists side-effects, risky spots to double-check, and quick human verification steps."
    },
    implementationReport: {
      objective:
        `Give you high-ROI oversight on every turn in ${projectName} so you review changes in 2 minutes instead of 20.`,
      planAndWhy:
        "We keep the coding agent unconstrained while it works, then apply plain prose, an interactive SVG diagram, and verification checks at the reading boundary.",
      result:
        "Every turn renders a live node-and-arrow diagram, inline proof badges, and checkable verification items. Complex workflows also unlock an animated visual tour.",
      consequences:
        "Simple turns stay lightweight with zero video clutter. Confirmed takeaways persist directly into ZCode MEMORY.md."
    },
    proofClaims: [
      { claim: "Diagrams render on every bug and implementation turn", evidence: "Unified SVG Diagram Renderer", status: "verified" },
      { claim: "Confirmed lessons persist across sessions", evidence: "ZCode MEMORY.md sync", status: "verified" }
    ],
    uncertaintyAudit: [
      { area: "First turn baseline", reason: "No code changes run yet in this sample card — run a prompt to inspect real files.", riskLevel: "low" }
    ],
    verificationChecklist: [
      { id: "chk-welcome-1", text: "Click any node in the diagram above to inspect its role and risk", source: "SVG Diagram", risk: "low", checked: false },
      { id: "chk-welcome-2", text: "Confirm a useful takeaway below to save it to MEMORY.md", source: "ZCode Memory", risk: "low", checked: false }
    ],
    lessonsLearned: [
      {
        id: "sample-lesson-1",
        slug: "vibe-debrief-memory-loop",
        title: "Save verified pitfalls and patterns into ZCode Memory",
        summary:
          "Click 'Confirm & Save to ZCode Memory' on any real lesson so ZCode avoids repeating mistakes across sessions.",
        why: "Multi-project vibe coding moves fast when project rules stick automatically.",
        howToApply:
          "Review Section 4 checks after a turn, promote or confirm key rules, and keep MEMORY.md concise.",
        memoryType: "feedback",
        confirmed: false
      }
    ],
    touchedFiles: [],
    complexity: { level: "simple", score: 1, reason: "Welcome overview (1 single view)" },
    explainerScenes: []
  };
  base.ste100Metrics = computeSte100Metrics(base);
  return ensureDebriefEnriched(base, { projectName, activePersona: personaId });
}

// ============================================================================
// RUNG 1: ASD-STE100 ("80% Simplified Technical English") Engine
// ============================================================================

const STE_REPLACEMENTS = [
  [/\butilize(s|d|ing)?\b/gi, (_, s) => `use${s === "d" ? "d" : s === "ing" ? "ing" : s === "s" ? "s" : ""}`],
  [/\bcommence(s|d|ing)?\b/gi, (_, s) => `start${s === "d" ? "ed" : s === "ing" ? "ing" : s === "s" ? "s" : ""}`],
  [/\bterminate(s|d|ing)?\b/gi, (_, s) => `stop${s === "d" ? "ped" : s === "ing" ? "ping" : s === "s" ? "s" : ""}`],
  [/\bfacilitate(s|d|ing)?\b/gi, (_, s) => `help${s === "d" ? "ed" : s === "ing" ? "ing" : s === "s" ? "s" : ""}`],
  [/\bleverage(s|d|ing)?\b/gi, (_, s) => `use${s === "d" ? "d" : s === "ing" ? "ing" : s === "s" ? "s" : ""}`],
  [/\bsubsequently\b/gi, "then"],
  [/\bin order to\b/gi, "to"],
  [/\bdue to the fact that\b/gi, "because"],
  [/\bat this point in time\b/gi, "now"],
  [/\bprior to\b/gi, "before"],
  [/\bapproximately\b/gi, "about"],
  [/\badditionally,\s*/gi, "Also, "],
  [/\bfurthermore,\s*/gi, "Also, "],
  [/\bmoreover,\s*/gi, "Also, "],
  [/\bit appears that\s+/gi, ""],
  [/\bbasically,\s*/gi, ""],
  [/\bessentially,\s*/gi, ""],
  [/\bin general,\s*/gi, ""]
];

export function applySte100Polish(text) {
  let out = String(text || "").trim();
  if (!out) return "";
  for (const [rx, replacement] of STE_REPLACEMENTS) {
    out = out.replace(rx, replacement);
  }
  out = out.replace(/\s{2,}/g, " ").trim();
  if (out.length > 0) {
    out = out[0].toUpperCase() + out.slice(1);
  }
  return out;
}

export function computeSte100Metrics(debrief) {
  if (!debrief) {
    return { score: 85, avgSentenceWords: 12, longSentenceCount: 0, totalWords: 20, estimatedReadSeconds: 15, grade: "STE-80" };
  }
  const isBug = debrief.responseType === "bug";
  const chunks = [
    debrief.tldrHeadline,
    debrief.realWorldAnalogy,
    ...(isBug
      ? [debrief.bugReport?.cause, debrief.bugReport?.plan, debrief.bugReport?.successSummary, debrief.bugReport?.consequences]
      : [
          debrief.implementationReport?.objective,
          debrief.implementationReport?.planAndWhy,
          debrief.implementationReport?.result,
          debrief.implementationReport?.consequences
        ])
  ]
    .filter(Boolean)
    .map((s) => String(s).trim());

  const fullText = chunks.join(" ");
  const sentences = fullText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

  const wordList = fullText.split(/\s+/).filter(Boolean);
  const totalWords = wordList.length;
  const sentenceWordCounts = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const avgSentenceWords = sentenceWordCounts.length
    ? Math.round((sentenceWordCounts.reduce((a, b) => a + b, 0) / sentenceWordCounts.length) * 10) / 10
    : 12;
  const longSentenceCount = sentenceWordCounts.filter((c) => c > 25).length;
  const passiveMatches = (fullText.match(/\b(was|were|is|are|been)\s+\w+ed\b/gi) || []).length;
  const jargonMatches = (fullText.match(/\b(utilize|commence|terminate|facilitate|leverage|subsequently|additionally|furthermore|moreover)\b/gi) || []).length;

  let score = 96;
  if (avgSentenceWords > 20) score -= Math.min(22, Math.round((avgSentenceWords - 20) * 2.2));
  score -= longSentenceCount * 5;
  score -= Math.min(12, passiveMatches * 2);
  score -= Math.min(15, jargonMatches * 5);
  score = Math.max(40, Math.min(99, score));

  const estimatedReadSeconds = Math.max(15, Math.round(totalWords / 3.3));
  const grade = score >= 80 ? "STE-80" : score >= 65 ? "Clear" : "Dense";

  return {
    score,
    avgSentenceWords,
    longSentenceCount,
    totalWords,
    estimatedReadSeconds,
    grade
  };
}

// ============================================================================
// File Role, Risk & Intent Classification
// ============================================================================

export function classifyFileRole(filePath) {
  const f = String(filePath || "").replace(/\\/g, "/");
  const lower = f.toLowerCase();
  if (lower.includes("test") || lower.includes("spec")) {
    return { path: f, shortName: basename(f), role: "Test / Verification", icon: "🧪", color: "purple", risk: "low", intent: "Verify" };
  }
  if (lower.endsWith(".xaml") || lower.endsWith(".html") || lower.endsWith(".css") || lower.endsWith(".tsx") || lower.endsWith(".jsx") || lower.includes("/views/") || lower.includes("/ui/")) {
    return { path: f, shortName: basename(f), role: "Visual UI / View", icon: "🖥️", color: "accent", risk: "medium", intent: "UI Surface" };
  }
  if (lower.includes("auth") || lower.includes("migrat") || lower.includes("payment") || lower.includes("security") || lower.includes("hook") || lower.includes("server")) {
    return { path: f, shortName: basename(f), role: "Core Logic / Service", icon: "⚙️", color: "danger", risk: "high", intent: "Critical Path" };
  }
  if (lower.includes("viewmodel") || lower.includes("controller") || lower.includes("store") || lower.includes("state")) {
    return { path: f, shortName: basename(f), role: "State / ViewModel", icon: "🎛️", color: "warning", risk: "medium", intent: "State Flow" };
  }
  if (lower.includes("service") || lower.includes("engine") || lower.endsWith(".cs") || lower.endsWith(".mjs") || lower.endsWith(".ts") || lower.endsWith(".py")) {
    return { path: f, shortName: basename(f), role: "Core Logic / Service", icon: "⚙️", color: "success", risk: "medium", intent: "Core Logic" };
  }
  if (lower.endsWith(".json") || lower.endsWith(".yaml") || lower.endsWith(".toml") || lower.endsWith(".md")) {
    return { path: f, shortName: basename(f), role: "Config / Docs", icon: "📋", color: "muted", risk: "low", intent: "Config / Docs" };
  }
  return { path: f, shortName: basename(f), role: "Project File", icon: "📄", color: "accent", risk: "low", intent: "Support" };
}

// ============================================================================
// Complexity Gate (Gates Rung 4 Animated Explainer to Complex Workflows Only)
// ============================================================================

export function assessWorkflowComplexity({
  touchedFiles = [],
  diagram = null,
  assistantMessage = "",
  userPrompt = "",
  complexityOverride = null
} = {}) {
  if (complexityOverride === "complex" || complexityOverride === "simple") {
    return {
      level: complexityOverride,
      score: complexityOverride === "complex" ? 6 : 1,
      reason: complexityOverride === "complex" ? "Marked complex for animated walkthrough" : "Marked simple"
    };
  }

  const normalizedFiles = (touchedFiles || []).map((f) => (typeof f === "string" ? classifyFileRole(f) : f));
  const distinctLayers = new Set(normalizedFiles.map((f) => f.role));
  const highRiskCount = normalizedFiles.filter((f) => f.risk === "high").length;
  const nodeCount = Array.isArray(diagram?.nodes) ? diagram.nodes.length : 0;
  const edgeCount = Array.isArray(diagram?.edges) ? diagram.edges.length : 0;
  const hasBranching = edgeCount > Math.max(0, nodeCount - 1) && nodeCount >= 3;

  let score = 0;
  const reasons = [];

  if (normalizedFiles.length >= 5) {
    score += 3;
    reasons.push(`${normalizedFiles.length} files changed`);
  } else if (normalizedFiles.length >= 3) {
    score += 2;
    reasons.push(`${normalizedFiles.length} files changed`);
  }

  if (distinctLayers.size >= 3) {
    score += 3;
    reasons.push(`${distinctLayers.size} architectural layers`);
  } else if (distinctLayers.size >= 2) {
    score += 2;
    reasons.push(`${distinctLayers.size} layers`);
  }

  if (hasBranching || nodeCount >= 5) {
    score += 2;
    reasons.push("multi-branch data flow");
  } else if (nodeCount >= 4 && normalizedFiles.length >= 2) {
    score += 1;
  }

  if (highRiskCount >= 1) {
    score += 1;
    reasons.push("critical-path file touched");
  }

  const combinedText = `${userPrompt || ""}\n${assistantMessage || ""}`;
  if (combinedText.length > 2200 || /\b(architecture|pipeline|orchestrat|migration|state\s*machine|end-to-end|multi-step)\b/i.test(combinedText)) {
    score += 1;
    if (reasons.length === 0) reasons.push("multi-step architecture");
  }

  const level = score >= 4 ? "complex" : "simple";
  return {
    level,
    score,
    reason: reasons.length
      ? reasons.slice(0, 2).join(" + ")
      : normalizedFiles.length
      ? `Focused ${normalizedFiles.length}-file change`
      : "Single-concept turn"
  };
}

// ============================================================================
// RUNG 2: Always-On Diagram Synthesizer (Every Response Gets a Diagram)
// ============================================================================

export function buildDefaultDiagram(debrief, explicitDiagram = null) {
  const isBug = debrief?.responseType === "bug";
  const touched = Array.isArray(debrief?.touchedFiles) ? debrief.touchedFiles : [];

  if (explicitDiagram && Array.isArray(explicitDiagram.nodes) && explicitDiagram.nodes.length > 0) {
    const nodes = explicitDiagram.nodes.slice(0, 6).map((n, idx) => ({
      id: String(n.id || `n${idx + 1}`),
      label: String(n.label || `Step ${idx + 1}`).slice(0, 32),
      sublabel: String(n.sublabel || "").slice(0, 40),
      role: String(n.role || "Component"),
      file: String(n.file || ""),
      risk: ["low", "medium", "high"].includes(n.risk) ? n.risk : "low",
      status: ["done", "active", "pending", "warning"].includes(n.status) ? n.status : "done",
      ...(n.techLabel ? { techLabel: String(n.techLabel) } : {}),
      ...(n.lane ? { lane: String(n.lane) } : {}),
      ...(n.branch ? { branch: String(n.branch) } : {})
    }));

    const nodeIds = new Set(nodes.map((n) => n.id));
    let edges = Array.isArray(explicitDiagram.edges)
      ? explicitDiagram.edges
          .filter((e) => nodeIds.has(String(e.from)) && nodeIds.has(String(e.to)))
          .map((e, idx) => ({
            from: String(e.from),
            to: String(e.to),
            stepNumber: Number(e.stepNumber || idx + 1),
            label: String(e.label || `Step ${idx + 1}`).slice(0, 30),
            risk: ["low", "medium", "high"].includes(e.risk) ? e.risk : "low",
            ...(e.techLabel ? { techLabel: String(e.techLabel) } : {}),
            ...(e.animated !== undefined ? { animated: Boolean(e.animated) } : {})
          }))
      : [];

    if (edges.length === 0 && nodes.length > 1) {
      edges = nodes.slice(0, -1).map((n, idx) => ({
        from: n.id,
        to: nodes[idx + 1].id,
        stepNumber: idx + 1,
        label: "Flows to",
        risk: "low"
      }));
    }

    const grammar = explicitDiagram.grammar || explicitDiagram.diagramType || (isBug ? "cause-effect" : "architecture");
    const diagramType = explicitDiagram.diagramType || explicitDiagram.grammar || (isBug ? "cause-effect" : "architecture");
    const title = explicitDiagram.title || (isBug ? "Root Cause to Fix Verification" : "Component & Data Flow");
    const techTitle = explicitDiagram.techTitle || title;
    const viewBoxWidth = Number(explicitDiagram.viewBoxWidth) || 460;
    const groups = Array.isArray(explicitDiagram.groups) ? explicitDiagram.groups : [];

    return {
      grammar,
      diagramType,
      title,
      techTitle,
      viewBoxWidth,
      groups,
      nodes,
      edges
    };
  }

  // Auto-synthesize from real touched files first so nodes always carry real names
  if (touched.length >= 2) {
    const selectedFiles = touched.slice(0, 4);
    const nodes = [
      {
        id: "n-trigger",
        label: isBug ? "Error Trigger" : "User Goal",
        sublabel: isBug ? "Broken state" : "New capability",
        role: "Input",
        file: "",
        risk: isBug ? "high" : "low",
        status: isBug ? "warning" : "done"
      },
      ...selectedFiles.map((f, idx) => ({
        id: `n-file-${idx + 1}`,
        label: f.shortName || `File ${idx + 1}`,
        sublabel: f.intent || f.role || "Updated",
        role: f.role || "Project File",
        file: f.path || f.shortName || "",
        risk: f.risk || "medium",
        status: idx === selectedFiles.length - 1 ? "active" : "done"
      }))
    ];

    const hasTest = selectedFiles.some((f) => f.role === "Test / Verification");
    if (!hasTest && nodes.length < 5) {
      nodes.push({
        id: "n-outcome",
        label: isBug ? (debrief?.bugReport?.succeeded === "no" ? "Blocked" : "Fixed State") : "Verified Result",
        sublabel: isBug ? "Runtime check" : "Ready to use",
        role: "Outcome",
        file: "",
        risk: debrief?.bugReport?.succeeded === "no" ? "high" : "low",
        status: debrief?.bugReport?.succeeded === "no" ? "warning" : "done"
      });
    }

    const edges = nodes.slice(0, -1).map((node, idx) => ({
      from: node.id,
      to: nodes[idx + 1].id,
      stepNumber: idx + 1,
      label:
        idx === 0
          ? isBug
            ? "Hits"
            : "Updates"
          : idx === nodes.length - 2
          ? "Produces"
          : "Flows to",
      risk: nodes[idx + 1].risk || "low"
    }));

    const grammar = isBug ? "cause-effect" : "architecture";
    const title = isBug ? "Bug Cause → Patched Files → Outcome" : "Goal → Changed Components → Result";
    return {
      grammar,
      diagramType: grammar,
      title,
      techTitle: title,
      viewBoxWidth: 460,
      groups: [],
      nodes,
      edges
    };
  }

  // Fallback for 0 or 1 touched file: turn visualFlow (or canonical steps) into a connected SVG diagram
  const flow = Array.isArray(debrief?.visualFlow) && debrief.visualFlow.length > 0
    ? debrief.visualFlow
    : isBug
    ? [
        { step: "1", title: "Root Cause", subtitle: "Trigger isolated", status: "warning" },
        { step: "2", title: touched[0]?.shortName || "Targeted Patch", subtitle: "Fix applied", status: "done" },
        { step: "3", title: "Verify Fix", subtitle: "Outcome checked", status: "done" },
        { step: "4", title: "Ripple & Rule", subtitle: "Save lesson", status: "active" }
      ]
    : [
        { step: "1", title: "Objective", subtitle: "Core goal", status: "done" },
        { step: "2", title: touched[0]?.shortName || "Plan & Build", subtitle: "Simplest path", status: "done" },
        { step: "3", title: "Result", subtitle: "Working state", status: "done" },
        { step: "4", title: "Impact & Rule", subtitle: "Verify & save", status: "active" }
      ];

  const nodes = flow.slice(0, 5).map((step, idx) => ({
    id: `n-step-${idx + 1}`,
    label: idx === 1 && touched[0]?.shortName ? touched[0].shortName : String(step.title || `Step ${idx + 1}`).slice(0, 26),
    sublabel: String(step.subtitle || "").slice(0, 34),
    role: idx === 1 && touched[0] ? touched[0].role : "Flow Step",
    file: idx === 1 && touched[0] ? touched[0].path : "",
    risk: idx === 1 && touched[0] ? touched[0].risk : step.status === "warning" ? "high" : "low",
    status: step.status || "done"
  }));

  const edges = nodes.slice(0, -1).map((node, idx) => ({
    from: node.id,
    to: nodes[idx + 1].id,
    stepNumber: idx + 1,
    label: idx === 0 ? "Triggers" : idx === nodes.length - 2 ? "Delivers" : "Next",
    risk: nodes[idx + 1].risk || "low"
  }));

  const fallbackGrammar = isBug ? "cause-effect" : "state-flow";
  const fallbackTitle = isBug ? "Cause-to-Fix Flow Diagram" : "Implementation Flow Diagram";
  return {
    grammar: fallbackGrammar,
    diagramType: fallbackGrammar,
    title: fallbackTitle,
    techTitle: fallbackTitle,
    viewBoxWidth: 460,
    groups: [],
    nodes,
    edges
  };
}

// ============================================================================
// Story 5.2 (AD-14): 5-Grammar diagramSpec Normalizer & Lane-Safe Edge Synthesis
// ============================================================================

export const VALID_DIAGRAM_GRAMMARS = Object.freeze([
  "sequence",
  "flow-diff",
  "subway-map",
  "before-after",
  "decision-tree"
]);

// Deterministic 4-to-5 mapping: legacy v0.2.0/v0.3.0 diagramType -> OQ-5 grammar.
const LEGACY_GRAMMAR_MAP = Object.freeze({
  sequence: "sequence",
  "state-flow": "flow-diff",
  "cause-effect": "before-after",
  architecture: "subway-map"
});

export function resolveDiagramGrammar(diagram, choices = []) {
  const rawGrammar = String(diagram?.grammar || "");
  const rawType = String(diagram?.diagramType || "");
  // Rule 1: two or more choices (or an explicit decision-tree) always win.
  if ((Array.isArray(choices) && choices.length >= 2) || rawGrammar === "decision-tree" || rawType === "decision-tree") {
    return "decision-tree";
  }
  // Rules 2-5: an explicit OQ-5 grammar is kept; legacy types map deterministically.
  // Object.hasOwn guards against prototype-chain keys ("constructor", "toString",
  // "__proto__") so the resolved grammar is always one of the 5 valid strings.
  if (VALID_DIAGRAM_GRAMMARS.includes(rawGrammar)) return rawGrammar;
  if (VALID_DIAGRAM_GRAMMARS.includes(rawType)) return rawType;
  if (Object.hasOwn(LEGACY_GRAMMAR_MAP, rawType)) return LEGACY_GRAMMAR_MAP[rawType];
  if (Object.hasOwn(LEGACY_GRAMMAR_MAP, rawGrammar)) return LEGACY_GRAMMAR_MAP[rawGrammar];
  return "subway-map";
}

// Auto-synthesized edges chain nodes sequentially. In "before-after" grammar the
// chain stays inside each lane: the last "before" node never bridges into the
// first "after" node (AD-14 lane-safe edge synthesis).
export function synthesizeLaneSafeEdges(nodes, grammar = "sequence") {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  if (safeNodes.length < 2) return [];

  const chain = (laneNodes) =>
    laneNodes.slice(0, -1).map((node, idx) => ({
      from: node.id,
      to: laneNodes[idx + 1].id,
      label: "Flows to",
      risk: laneNodes[idx + 1].risk || "low",
      animated: false
    }));

  if (grammar === "before-after") {
    const beforeNodes = safeNodes.filter((n) => String(n.lane || "") === "before");
    const afterNodes = safeNodes.filter((n) => String(n.lane || "") === "after");
    const otherNodes = safeNodes.filter((n) => !["before", "after"].includes(String(n.lane || "")));
    return [...chain(beforeNodes), ...chain(afterNodes), ...chain(otherNodes)];
  }

  return chain(safeNodes);
}

export function normalizeDiagramSpec(diagram, { choices = [] } = {}) {
  const source = diagram && typeof diagram === "object" ? diagram : {};
  const grammar = resolveDiagramGrammar(source, choices);
  const title = String(source.title || "Component & Data Flow");
  const techTitle = String(source.techTitle || title);

  const nodes = (Array.isArray(source.nodes) ? source.nodes : []).slice(0, 6).map((n, idx) => ({
    id: String(n.id || `n${idx + 1}`),
    label: String(n.label || `Step ${idx + 1}`).slice(0, 32),
    sublabel: String(n.sublabel || "").slice(0, 40),
    role: String(n.role || "Component"),
    file: String(n.file || ""),
    risk: ["low", "medium", "high"].includes(n.risk) ? n.risk : "low",
    status: ["done", "active", "pending", "warning"].includes(n.status) ? n.status : "done",
    ...(n.techLabel ? { techLabel: String(n.techLabel) } : {}),
    ...(n.lane ? { lane: String(n.lane) } : {}),
    ...(n.branch ? { branch: String(n.branch) } : {})
  }));

  const groups = (Array.isArray(source.groups) ? source.groups : []).map((g, idx) => ({
    id: String(g?.id || `g${idx + 1}`),
    label: String(g?.label || `Group ${idx + 1}`),
    lane: String(g?.lane || "")
  }));

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  let edges = (Array.isArray(source.edges) ? source.edges : [])
    .filter((e) => e && nodeById.has(String(e.from)) && nodeById.has(String(e.to)))
    .map((e) => ({
      from: String(e.from),
      to: String(e.to),
      label: String(e.label || "Flows to").slice(0, 30),
      risk: ["low", "medium", "high"].includes(e.risk) ? e.risk : "low",
      ...(e.techLabel ? { techLabel: String(e.techLabel) } : {}),
      animated: Boolean(e.animated)
    }));

  if (grammar === "before-after") {
    // Lane safety: drop any edge that bridges the before lane and the after lane.
    edges = edges.filter((e) => {
      const fromLane = nodeById.get(e.from)?.lane || "";
      const toLane = nodeById.get(e.to)?.lane || "";
      const crossesLanes =
        (fromLane === "before" && toLane === "after") || (fromLane === "after" && toLane === "before");
      return !crossesLanes;
    });
  }

  if (edges.length === 0 && nodes.length > 1) {
    edges = synthesizeLaneSafeEdges(nodes, grammar);
  }

  edges = edges.map((e, idx) => ({ ...e, stepNumber: idx + 1 }));

  return {
    grammar,
    diagramType: grammar,
    title,
    techTitle,
    viewBoxWidth: 460,
    groups,
    nodes,
    edges
  };
}

// ============================================================================
// Epistemic Safety: Card 3 Proof Claims & Card 4 Uncertainty / Checklist
// ============================================================================

export function buildDefaultVerificationData(debrief, touchedFiles = [], lastCommandExitZero = null) {
  const isBug = debrief?.responseType === "bug";
  const normalizedFiles = (touchedFiles || []).map((f) => (typeof f === "string" ? classifyFileRole(f) : f));
  const hasTests = normalizedFiles.some((f) => f.role === "Test / Verification");
  const hasHighRisk = normalizedFiles.some((f) => f.risk === "high");

  const proofClaims = [];
  if (lastCommandExitZero === true) {
    proofClaims.push({
      claim: "Latest shell command completed cleanly",
      evidence: "Bash exit 0",
      status: "verified"
    });
  } else if (lastCommandExitZero === false) {
    proofClaims.push({
      claim: "Latest shell command reported an error",
      evidence: "Bash error signal",
      status: "unverified"
    });
  }

  if (normalizedFiles.length > 0) {
    proofClaims.push({
      claim: `Updated ${normalizedFiles.length} workspace file(s)`,
      evidence: normalizedFiles.slice(0, 2).map((f) => f.shortName).join(", "),
      status: "verified"
    });
  } else {
    proofClaims.push({
      claim: "Response is an explanation or analysis (no files modified)",
      evidence: "0 workspace edits",
      status: "inferred"
    });
  }

  if (hasTests) {
    proofClaims.push({
      claim: "Test/spec coverage touched in this turn",
      evidence: normalizedFiles.find((f) => f.role === "Test / Verification")?.shortName || "test file",
      status: "verified"
    });
  }

  const uncertaintyAudit = [];
  if (lastCommandExitZero !== true) {
    uncertaintyAudit.push({
      area: "Runtime & test verification",
      reason: "No passing command or test run was recorded in this turn — behavior is inferred from code.",
      riskLevel: isBug ? "high" : "medium"
    });
  }
  if (hasHighRisk) {
    const risky = normalizedFiles.find((f) => f.risk === "high");
    uncertaintyAudit.push({
      area: `Critical-path file (${risky.shortName})`,
      reason: "Touches core server, auth, state, or hook wiring where silent edge cases matter.",
      riskLevel: "high"
    });
  }
  if (!hasTests && normalizedFiles.length >= 2) {
    uncertaintyAudit.push({
      area: "Cross-file integration",
      reason: `${normalizedFiles.length} files changed without an automated test update.`,
      riskLevel: "medium"
    });
  }
  if (uncertaintyAudit.length === 0) {
    uncertaintyAudit.push({
      area: "Edge-case inputs",
      reason: "Core happy path looks solid; verify unusual or empty inputs manually.",
      riskLevel: "low"
    });
  }

  const verificationChecklist = [];
  if (lastCommandExitZero !== true) {
    verificationChecklist.push({
      id: "chk-run-smoke",
      text: isBug ? "Re-run the failing action to confirm the error stays gone" : "Run a quick build or smoke test for the new behavior",
      source: "Runtime Check",
      risk: isBug ? "high" : "medium",
      checked: false
    });
  }
  if (normalizedFiles.length > 0) {
    verificationChecklist.push({
      id: "chk-inspect-node",
      text: `Spot-check changes in ${normalizedFiles[0].shortName}${normalizedFiles.length > 1 ? ` (+${normalizedFiles.length - 1} more)` : ""}`,
      source: normalizedFiles[0].shortName,
      risk: normalizedFiles[0].risk || "low",
      checked: false
    });
  } else {
    verificationChecklist.push({
      id: "chk-confirm-claim",
      text: "Check the top assumption in 'Watch Out' against your actual code",
      source: "Code Reality",
      risk: "low",
      checked: false
    });
  }

  return {
    proofClaims: proofClaims.slice(0, 3),
    uncertaintyAudit: uncertaintyAudit.slice(0, 3),
    verificationChecklist: verificationChecklist.slice(0, 3)
  };
}

// ============================================================================
// RUNG 4: Complex-Only 3b1b-Style Animated Explainer Scenes + Script
// ============================================================================

export function buildExplainerScenesForDebrief(debrief) {
  if (!debrief) return [];
  const isBug = debrief.responseType === "bug";
  const diagram = debrief.diagram || buildDefaultDiagram(debrief);
  const nodes = diagram.nodes || [];
  const nodeIds = nodes.map((n) => n.id);

  const scenes = [
    {
      id: "scene-1",
      durationSec: 7,
      title: isBug ? "1. The Trigger & Root Cause" : "1. The Goal & Architecture",
      visualType: "highlight-start",
      highlightNodeIds: nodeIds.slice(0, 1),
      callout: applySte100Polish(debrief.tldrHeadline || "Overview"),
      narration: applySte100Polish(
        isBug
          ? debrief.bugReport?.cause || debrief.tldrHeadline
          : debrief.implementationReport?.objective || debrief.tldrHeadline
      )
    },
    {
      id: "scene-2",
      durationSec: 8,
      title: isBug ? "2. The Fix Strategy" : "2. Plan & Design Choice",
      visualType: "pulse-flow",
      highlightNodeIds: nodeIds.slice(0, Math.min(3, nodeIds.length)),
      callout: applySte100Polish(debrief.realWorldAnalogy || "Step-by-step flow"),
      narration: applySte100Polish(
        isBug
          ? debrief.bugReport?.plan || "We apply a targeted patch to stop the failure."
          : debrief.implementationReport?.planAndWhy || "We chose the simplest decoupled path."
      )
    },
    {
      id: "scene-3",
      durationSec: 7,
      title: isBug ? "3. Fix Outcome & Proof" : "3. Delivered Result",
      visualType: "highlight-end",
      highlightNodeIds: nodeIds.slice(Math.max(0, nodeIds.length - 2)),
      callout: isBug ? `Status: ${(debrief.bugReport?.succeeded || "yes").toUpperCase()}` : "Working Delivery",
      narration: applySte100Polish(
        isBug
          ? debrief.bugReport?.successSummary || "Check whether the fix holds."
          : debrief.implementationReport?.result || "The new capability is active."
      )
    },
    {
      id: "scene-4",
      durationSec: 7,
      title: "4. Ripple Effects & What to Verify",
      visualType: "audit-warning",
      highlightNodeIds: nodeIds,
      callout: (debrief.uncertaintyAudit?.[0]?.area || "Verify edge cases"),
      narration: applySte100Polish(
        `${
          isBug ? debrief.bugReport?.consequences || "" : debrief.implementationReport?.consequences || ""
        } Watch out for: ${debrief.uncertaintyAudit?.[0]?.reason || "verify key inputs."}`.trim()
      )
    }
  ];

  return scenes;
}

export function buildExplainerScenesIfComplex(debrief, complexity, force = false) {
  if (!force && complexity?.level !== "complex") {
    return [];
  }
  return buildExplainerScenesForDebrief(debrief);
}

export function buildPlainTextScript(scenes = []) {
  if (!Array.isArray(scenes) || scenes.length === 0) return "";
  return scenes
    .map((s, i) => `[Scene ${i + 1} · ${s.durationSec || 7}s] ${s.title}\n${s.narration}`)
    .join("\n\n");
}

export function slugify(text) {
  return String(text || "lesson")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "vibe-lesson";
}

export const VALID_VERDICTS = Object.freeze(["Solved", "Built", "Explained", "Blocked", "Planned"]);
export const VALID_WAITING_STATES = Object.freeze(["choice", "action", "reply", "blocked", "none"]);
export const VALID_MICRO_BLOCKS = Object.freeze(["unclear", "choices", "diagram", "proof-audit", "concepts", "lessons"]);
export const VALID_TARGET_PLUGINS = Object.freeze(["excalidraw", "visualize", "vectorcraft", "designcraft"]);
export const VALID_MICRO_TYPES = Object.freeze(["loop-3node", "pipeline-3node", "split-compare"]);

export function normalizeVerdict(verdict, debrief = {}) {
  if (typeof verdict === "string" && VALID_VERDICTS.includes(verdict)) {
    return verdict;
  }
  if (debrief.responseType === "bug") {
    return debrief.bugReport?.succeeded === "no" ? "Blocked" : "Solved";
  }
  return "Built";
}

export function normalizeChoices(choices) {
  if (!Array.isArray(choices)) return [];
  return choices.map((c, idx) => ({
    id: String(c.id || `choice-${c.key || idx + 1}`),
    key: String(c.key || String.fromCharCode(65 + idx)),
    title: String(c.title || `Option ${c.key || idx + 1}`),
    plainSubtext: String(c.plainSubtext || ""),
    techSubtext: String(c.techSubtext || ""),
    messagePrompt: String(c.messagePrompt || `Let's proceed with Option ${c.key || idx + 1}: ${c.title || ""}`.trim()),
    picked: Boolean(c.picked),
    tradeOffs: Array.isArray(c.tradeOffs)
      ? c.tradeOffs.map((t) => ({
          label: String(t.label || ""),
          score: Math.min(100, Math.max(0, Number(t.score) || 0))
        }))
      : []
  }));
}

const DEFAULT_WAITING_LABELS = Object.freeze({
  choice: "Pick a Choice",
  action: "Verify / Run",
  reply: "Answer Question",
  blocked: "Blocked",
  none: "All Clear"
});

export function normalizeWaitingOnYou(waitingOnYou, { choices = [], verdict = "Built", debrief = {}, state = {} } = {}) {
  let waitingState = VALID_WAITING_STATES.includes(waitingOnYou?.state)
    ? waitingOnYou.state
    : choices.length > 0
    ? "choice"
    : verdict === "Blocked"
    ? "blocked"
    : (debrief.proofClaims || []).some((p) => p.status === "unverified")
    ? "action"
    : "none";

  const label = String(waitingOnYou?.label || DEFAULT_WAITING_LABELS[waitingState] || "All Clear");
  const prompt = String(
    waitingOnYou?.prompt ||
      (waitingState === "choice"
        ? `Choose from ${choices.length} option(s) to proceed.`
        : waitingState === "blocked"
        ? debrief.bugReport?.cause || "Investigation required before next action."
        : waitingState === "action"
        ? "Verify the latest changes or run suggested checks."
        : waitingState === "reply"
        ? "Clarification requested before continuing."
        : "All changes verified. Ready for next task.")
  );
  const allowInlineReply = waitingOnYou?.allowInlineReply !== undefined
    ? Boolean(waitingOnYou.allowInlineReply)
    : waitingState === "reply";

  let chips = Array.isArray(waitingOnYou?.chips)
    ? waitingOnYou.chips.slice(0, 4).map((chip, idx) => ({
        id: String(chip.id || `act-${idx + 1}`),
        key: String(chip.key || idx + 1),
        label: String(chip.label || "Action"),
        techLabel: String(chip.techLabel || ""),
        messagePrompt: String(chip.messagePrompt || chip.label || ""),
        primary: Boolean(chip.primary)
      }))
    : [];

  if (chips.length === 0 && waitingState === "choice" && choices.length > 0) {
    chips = choices.slice(0, 4).map((c, idx) => ({
      id: `choice-${c.key || c.id}`,
      key: String(c.key || idx + 1),
      label: c.title || `Option ${c.key}`,
      techLabel: c.techSubtext || "",
      messagePrompt: c.messagePrompt || `Option ${c.key}: ${c.title}`,
      primary: idx === 0
    }));
  }

  return {
    state: waitingState,
    label,
    prompt,
    allowInlineReply,
    chips
  };
}

export function normalizeXray(xray, debrief = {}, state = {}) {
  const isBug = debrief.responseType === "bug";
  const defaultPlainBullets = isBug
    ? [debrief.bugReport?.cause, debrief.bugReport?.plan, debrief.bugReport?.successSummary].filter(Boolean)
    : [debrief.implementationReport?.objective, debrief.implementationReport?.planAndWhy, debrief.implementationReport?.result].filter(Boolean);
  if (defaultPlainBullets.length === 0) {
    defaultPlainBullets.push(debrief.realWorldAnalogy || debrief.tldrHeadline || "Ready to verify.");
  }

  const touchedFiles = Array.isArray(debrief.touchedFiles) ? debrief.touchedFiles : [];
  const defaultPaths = touchedFiles
    .map((f) => (typeof f === "string" ? f : f?.path || f?.file || f?.shortName))
    .filter(Boolean);

  const defaultSymbols = touchedFiles
    .map((f) => (typeof f === "object" ? f?.shortName : String(f).split(/[/\\]/).pop()))
    .filter(Boolean);

  const defaultTechBullets = isBug
    ? [
        debrief.bugReport?.cause ? `Root cause: ${debrief.bugReport.cause}` : "",
        debrief.bugReport?.plan ? `Fix: ${debrief.bugReport.plan}` : "",
        debrief.bugReport?.successSummary ? `Status: ${debrief.bugReport.successSummary}` : ""
      ].filter(Boolean)
    : [
        debrief.implementationReport?.objective ? `Objective: ${debrief.implementationReport.objective}` : "",
        debrief.implementationReport?.planAndWhy ? `Plan: ${debrief.implementationReport.planAndWhy}` : "",
        debrief.implementationReport?.result ? `Result: ${debrief.implementationReport.result}` : ""
      ].filter(Boolean);
  if (defaultTechBullets.length === 0) {
    defaultTechBullets.push(debrief.tldrHeadline || "Changes applied.");
  }

  const proofClaims = Array.isArray(debrief.proofClaims) ? debrief.proofClaims : [];
  const defaultProofLines = proofClaims.map((p) => `${p.claim} (${p.evidence})`);

  const plainHeadline = String(xray?.plain?.headline || debrief.tldrHeadline || "");
  const plainSummary = Array.isArray(xray?.plain?.summaryBullets)
    ? xray.plain.summaryBullets.map(String)
    : defaultPlainBullets;

  const techHeadline = String(xray?.tech?.headline || debrief.tldrHeadline || "");
  const techSummary = Array.isArray(xray?.tech?.summaryBullets)
    ? xray.tech.summaryBullets.map(String)
    : defaultTechBullets;
  const symbols = Array.isArray(xray?.tech?.symbols)
    ? xray.tech.symbols.map(String)
    : defaultSymbols;
  const paths = Array.isArray(xray?.tech?.paths)
    ? xray.tech.paths.map(String)
    : defaultPaths;
  const commands = Array.isArray(xray?.tech?.commands)
    ? xray.tech.commands.map(String)
    : [];
  const exitCodes = Array.isArray(xray?.tech?.exitCodes)
    ? xray.tech.exitCodes.map(Number)
    : state.lastCommandExitZero !== undefined && state.lastCommandExitZero !== null
    ? [state.lastCommandExitZero ? 0 : 1]
    : [];
  const proofLines = Array.isArray(xray?.tech?.proofLines)
    ? xray.tech.proofLines.map(String)
    : defaultProofLines;

  return {
    plain: {
      headline: plainHeadline,
      summaryBullets: plainSummary
    },
    tech: {
      headline: techHeadline,
      summaryBullets: techSummary,
      symbols,
      paths,
      commands,
      exitCodes,
      proofLines
    }
  };
}

export function normalizeConcepts(concepts) {
  if (!Array.isArray(concepts)) return [];
  return concepts.slice(0, 6).map((c, idx) => {
    const slug = String(c.slug || slugify(c.label || `concept-${idx + 1}`));
    const label = String(c.label || "Concept");
    const techSymbol = String(c.techSymbol || "");
    const targetPlugin = VALID_TARGET_PLUGINS.includes(c.targetPlugin) ? c.targetPlugin : "visualize";
    const microType = VALID_MICRO_TYPES.includes(c.stage1?.microVisualSpec?.type)
      ? c.stage1.microVisualSpec.type
      : "pipeline-3node";
    const microNodes = Array.isArray(c.stage1?.microVisualSpec?.nodes)
      ? c.stage1.microVisualSpec.nodes.map(String).slice(0, 3)
      : ["Input", "Process", "Output"];

    return {
      slug,
      label,
      techSymbol,
      targetPlugin,
      stage1: {
        definition: String(c.stage1?.definition || ""),
        analogy: String(c.stage1?.analogy || ""),
        microVisualSpec: {
          type: microType,
          nodes: microNodes
        }
      },
      stage2: {
        howItWorks: String(c.stage2?.howItWorks || ""),
        keyTradeOff: String(c.stage2?.keyTradeOff || ""),
        inYourCodebase: String(c.stage2?.inYourCodebase || "")
      },
      stage2Prompt: String(c.stage2Prompt || "")
    };
  });
}

export function normalizeMicroBlocks(microBlocks, context = {}) {
  if (Array.isArray(microBlocks) && microBlocks.length > 0) {
    const filtered = microBlocks.filter((b) => VALID_MICRO_BLOCKS.includes(b));
    if (filtered.length > 0) return filtered;
  }
  const blocks = [];
  if ((typeof context.heuristicConfidence === "number" && context.heuristicConfidence < 0.55) || Boolean(context.rawQuote)) {
    blocks.push("unclear");
  }
  if (Array.isArray(context.choices) && context.choices.length > 0) {
    blocks.push("choices");
  }
  blocks.push("diagram");
  blocks.push("proof-audit");
  if (Array.isArray(context.concepts) && context.concepts.length > 0) {
    blocks.push("concepts");
  }
  if (Array.isArray(context.lessonsLearned) && context.lessonsLearned.length > 0) {
    blocks.push("lessons");
  }
  return blocks;
}

export function normalizeHeuristicConfidence(confidence, debrief = {}, state = {}) {
  if (typeof confidence === "number" && !Number.isNaN(confidence)) {
    return Math.max(0, Math.min(1, confidence));
  }
  if (debrief.bugReport?.succeeded === "no" || state.lastCommandExitZero === false) {
    return 0.45;
  }
  if (debrief.bugReport?.succeeded === "partial") {
    return 0.65;
  }
  return 0.9;
}

export function ensureDebriefEnriched(debrief, state = {}) {
  if (!debrief) {
    debrief = createWelcomeDebrief(state?.projectName || "Workspace", state?.activePersona);
  }

  const touched = (Array.isArray(debrief.touchedFiles) ? debrief.touchedFiles : [])
    .slice(0, STATE_COLLECTION_LIMITS.recentTouchedFiles)
    .map((f) => (typeof f === "string" ? classifyFileRole(f) : f));

  const choices = normalizeChoices(debrief.choices);

  const rawDiagram = debrief.diagramSpec || debrief.diagram;
  const diagram = buildDefaultDiagram(debrief, rawDiagram);
  // Keep explicit spec metadata even when nodes were auto-synthesized
  // (buildDefaultDiagram ignores metadata on node-less specs).
  if (rawDiagram && typeof rawDiagram === "object") {
    if (rawDiagram.grammar) diagram.grammar = rawDiagram.grammar;
    if (rawDiagram.diagramType) diagram.diagramType = rawDiagram.diagramType;
    if (rawDiagram.title) diagram.title = rawDiagram.title;
    if (rawDiagram.techTitle) diagram.techTitle = rawDiagram.techTitle;
    if (Array.isArray(rawDiagram.groups) && rawDiagram.groups.length > 0) diagram.groups = rawDiagram.groups;
  }

  // AD-14: normalize to the 5-grammar OQ-5 spec. diagramSpec is the sync alias
  // of debrief.diagram so v0.2.0/v0.3.0 callers read the exact same object.
  const diagramSpec = normalizeDiagramSpec(diagram, { choices });
  Object.assign(diagram, diagramSpec);

  const hasExplicitScenes = Array.isArray(debrief.explainerScenes) && debrief.explainerScenes.length > 0;
  const complexity =
    debrief.complexity ||
    assessWorkflowComplexity({
      touchedFiles: touched,
      diagram,
      assistantMessage: state.lastAssistantMessage || "",
      userPrompt: state.lastUserPrompt || "",
      complexityOverride: debrief.complexityOverride || (hasExplicitScenes ? "complex" : null)
    });

  const defaults = buildDefaultVerificationData(debrief, touched, state.lastCommandExitZero ?? null);
  const proofClaims =
    Array.isArray(debrief.proofClaims) && debrief.proofClaims.length > 0
      ? debrief.proofClaims.slice(0, 3).map((p) => ({
          claim: String(p.claim || ""),
          evidence: String(p.evidence || "Verified"),
          status: ["verified", "inferred", "unverified"].includes(p.status) ? p.status : "verified",
          ...(p.detail ? { detail: String(p.detail) } : {})
        }))
      : defaults.proofClaims;

  const uncertaintyAudit =
    Array.isArray(debrief.uncertaintyAudit) && debrief.uncertaintyAudit.length > 0
      ? debrief.uncertaintyAudit.slice(0, 3).map((u) => ({
          area: String(u.area || "Assumption"),
          reason: String(u.reason || ""),
          riskLevel: ["low", "medium", "high"].includes(u.riskLevel) ? u.riskLevel : "medium"
        }))
      : defaults.uncertaintyAudit;

  const verificationChecklist =
    Array.isArray(debrief.verificationChecklist) && debrief.verificationChecklist.length > 0
      ? debrief.verificationChecklist.slice(0, 4).map((c, idx) => ({
          id: c.id || `chk-${Date.now()}-${idx}`,
          text: String(c.text || ""),
          source: String(c.source || "Manual check"),
          risk: ["low", "medium", "high"].includes(c.risk) ? c.risk : "low",
          checked: Boolean(c.checked)
        }))
      : defaults.verificationChecklist;

  let explainerScenes = [];
  if (complexity.level === "complex") {
    explainerScenes =
      hasExplicitScenes
        ? debrief.explainerScenes.map((s, idx) => ({
            id: s.id || `scene-${idx + 1}`,
            durationSec: Number(s.durationSec || 7),
            title: String(s.title || `Scene ${idx + 1}`),
            visualType: s.visualType || "pulse-flow",
            highlightNodeIds: Array.isArray(s.highlightNodeIds) ? s.highlightNodeIds : [],
            callout: String(s.callout || ""),
            narration: String(s.narration || "")
          }))
        : buildExplainerScenesIfComplex({ ...debrief, diagram, uncertaintyAudit }, complexity, false);
  }

  const verdict = normalizeVerdict(debrief.verdict, debrief);
  const waitingOnYou = normalizeWaitingOnYou(debrief.waitingOnYou, {
    choices,
    verdict,
    debrief,
    state
  });
  const xray = normalizeXray(debrief.xray, { ...debrief, touchedFiles: touched, proofClaims }, state);
  const concepts = normalizeConcepts(debrief.concepts);
  const heuristicConfidence = normalizeHeuristicConfidence(debrief.heuristicConfidence, debrief, state);
  const rawQuote = debrief.rawQuote ? String(debrief.rawQuote).slice(0, 280) : "";
  const minimalMode = debrief.minimalMode !== undefined ? Boolean(debrief.minimalMode) : false;
  const lessonsLearned = Array.isArray(debrief.lessonsLearned) ? debrief.lessonsLearned : [];
  const microBlocks = normalizeMicroBlocks(debrief.microBlocks, {
    heuristicConfidence,
    rawQuote,
    choices,
    concepts,
    lessonsLearned
  });

  const enriched = {
    ...debrief,
    touchedFiles: touched,
    diagram,
    diagramSpec,
    complexity,
    proofClaims,
    uncertaintyAudit,
    verificationChecklist,
    explainerScenes,
    verdict,
    waitingOnYou,
    choices,
    xray,
    microBlocks,
    concepts,
    minimalMode,
    heuristicConfidence,
    rawQuote
  };
  enriched.ste100Metrics = computeSte100Metrics(enriched);
  return enriched;
}

/**
 * Attach a freshly computed git-hash freshness lock to a debrief object
 * (Story 9.2, FR-9).
 *
 * Reads paths from debrief.touchedFiles (objects with a path, or bare strings),
 * drops .zcode/ prefixes and unresolvable paths, hashes the files and HEAD via
 * captureFreshnessLock, and returns a new debrief with `freshness`.
 * If captureFreshnessLock yields null, returns the debrief unchanged.
 *
 * @param {string} workspaceRoot
 * @param {object} debrief
 * @returns {object}
 */
// Shared touchedFiles → watchable-paths filter so freshness locks and panel
// state always agree. The .zcode exclusion compares case-insensitively so a
// Windows-style ".Zcode/..." spelling can never sneak runtime state into a
// lock and flip spurious stale on every session save.
function collectWatchablePaths(workspaceRoot, touched) {
  const paths = [];
  const list = Array.isArray(touched) ? touched : [];
  for (const item of list) {
    const rawPath = typeof item === "string" ? item : (typeof item?.path === "string" ? item.path : null);
    if (!rawPath) continue;
    const target = resolveWorkspacePath(workspaceRoot, rawPath);
    if (!target) continue;
    const relLower = target.rel.toLowerCase();
    if (relLower === ".zcode" || relLower.startsWith(".zcode/")) continue;
    paths.push(target.rel);
  }
  return paths;
}

export function withFreshnessLock(workspaceRoot, debrief) {
  if (!debrief || typeof debrief !== "object") return debrief;
  const validPaths = collectWatchablePaths(workspaceRoot, debrief.touchedFiles);
  const lock = captureFreshnessLock(workspaceRoot, validPaths);
  if (lock === null) {
    return debrief;
  }
  return {
    ...debrief,
    freshness: lock
  };
}

// ============================================================================
// Response Classification & Heuristic Synthesis
// ============================================================================

export function detectResponseType(userPrompt, assistantMessage) {
  const combined = `${userPrompt || ""}\n${assistantMessage || ""}`.toLowerCase();
  const bugSignals = [
    /\bbug\b/,
    /\berror\b/,
    /\bexception\b/,
    /\bstack\s*trace\b/,
    /\bcrash(ed|es|ing)?\b/,
    /\bfail(ed|s|ing|ure)?\b/,
    /\bbroken\b/,
    /\bfix(ed|ing)?\b/,
    /\bissue\b/,
    /\bregression\b/,
    /\bnullreference/,
    /\btypeerror\b/,
    /\bsyntaxerror\b/,
    /\broot\s+cause\b/,
    /\bnot\s+working\b/,
    /\bwhy\s+is\s+it\b/
  ];
  const implSignals = [
    /\bimplement(ed|ation|ing)?\b/,
    /\bcreate(d|s)?\b/,
    /\bbuild(ing)?\b/,
    /\badd(ed|ing)?\b/,
    /\bfeature\b/,
    /\bpanel\b/,
    /\bplugin\b/,
    /\brefactor(ed|ing)?\b/,
    /\bdesign(ed|ing)?\b/,
    /\bintroduce(d)?\b/
  ];

  let bugScore = 0;
  let implScore = 0;

  for (const rx of bugSignals) {
    if (rx.test(combined)) bugScore += 1;
  }
  for (const rx of implSignals) {
    if (rx.test(combined)) implScore += 1;
  }

  const promptLower = String(userPrompt || "").toLowerCase();
  if (/\b(error|exception|bug|fix|broken|crash|failed|stack\s*trace)\b/.test(promptLower) && !/\bcreate\s+a\b/.test(promptLower)) {
    bugScore += 3;
  }
  if (/\b(create|implement|add|build|design|scaffold)\b/.test(promptLower)) {
    implScore += 3;
  }

  return bugScore > implScore ? "bug" : "implementation";
}

function cleanMarkdownText(raw) {
  return String(raw || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractSentences(text, maxSentences = 2) {
  const cleaned = cleanMarkdownText(text);
  if (!cleaned) return "";
  const parts = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18 && !s.startsWith("http"));
  return parts.slice(0, maxSentences).join(" ");
}

export function synthesizeHeuristicDebrief({
  workspaceRoot,
  userPrompt,
  assistantMessage,
  touchedFiles = [],
  lastCommandExitZero = null,
  persona = "vibe-mentor",
  forcedType = null,
  ste100Enabled = true
}) {
  const projectName = basename(workspaceRoot || process.cwd());
  const responseType = forcedType || detectResponseType(userPrompt, assistantMessage);
  const personaObj = PERSONAS.find((p) => p.id === persona) || PERSONAS[0];
  const classifiedFiles = touchedFiles.map(classifyFileRole);
  const fileNamesList = classifiedFiles.map((f) => f.shortName).slice(0, 4).join(", ");

  const firstSentences = extractSentences(assistantMessage, 2);
  const promptSnippet = extractSentences(userPrompt, 1) || "Your latest request";

  const hasTestsOrVerify =
    /\b(test(s)?\s+pass|verified|succeeded|build\s+succeeded|0\s+error|complete(d)?)\b/i.test(assistantMessage || "") ||
    lastCommandExitZero === true;
  const hasFailureSignal =
    /\b(failed|blocker|unable\s+to|error\s+occurred|could\s+not)\b/i.test(assistantMessage || "") &&
    !hasTestsOrVerify;

  const succeededStatus = hasFailureSignal ? "no" : hasTestsOrVerify || classifiedFiles.length > 0 ? "yes" : "partial";

  const polish = (txt) => (ste100Enabled ? applySte100Polish(txt) : String(txt || "").trim());

  const tldrHeadline = polish(
    responseType === "bug"
      ? `Bug Fix: ${extractSentences(assistantMessage, 1) || "Found the root cause and applied a targeted fix."}`
      : `Built: ${extractSentences(assistantMessage, 1) || "Added the requested feature with minimal complexity."}`
  );

  const realWorldAnalogy = polish(
    responseType === "bug"
      ? `${personaObj.analogyPrefix} Instead of rebuilding the whole engine for one warning light, we traced the loose wire${fileNamesList ? ` (${fileNamesList})` : ""}, fixed the link, and checked the output.`
      : `${personaObj.analogyPrefix} This adds a clean plug-in module${fileNamesList ? ` (${fileNamesList})` : ""} without tangling your existing wiring.`
  );

  const visualFlow =
    responseType === "bug"
      ? [
          { step: "1", icon: "🔴", title: "Root Cause", subtitle: classifiedFiles[0]?.shortName || "Trigger found", status: "done" },
          { step: "2", icon: "🛠️", title: "Fix Plan", subtitle: classifiedFiles.length ? `${classifiedFiles.length} file(s) patched` : "Targeted patch", status: "done" },
          {
            step: "3",
            icon: succeededStatus === "yes" ? "✅" : succeededStatus === "no" ? "❌" : "⚠️",
            title: succeededStatus === "yes" ? "Fix Succeeded" : succeededStatus === "no" ? "Needs Fix" : "Verify Fix",
            subtitle: succeededStatus === "yes" ? "Checks clean" : "Review edge cases",
            status: succeededStatus === "yes" ? "done" : "warning"
          },
          { step: "4", icon: "🧠", title: "Verify & Save", subtitle: "Audit + Memory", status: "active" }
        ]
      : [
          { step: "1", icon: "🎯", title: "Goal", subtitle: promptSnippet.slice(0, 32) + (promptSnippet.length > 32 ? "…" : ""), status: "done" },
          { step: "2", icon: "🧭", title: "Plan & Why", subtitle: "Simple, modular path", status: "done" },
          { step: "3", icon: "🏆", title: "Result", subtitle: classifiedFiles.length ? `${classifiedFiles.length} file(s) updated` : "Delivered", status: "done" },
          { step: "4", icon: "🌊", title: "Verify & Save", subtitle: "Audit + Memory", status: "active" }
        ];

  const bugReport = {
    cause: polish(
      extractTaggedSection(assistantMessage, ["cause", "root cause", "why it failed", "problem"]) ||
        firstSentences ||
        `Triggered during: "${promptSnippet}". Runtime state did not match what the code expected.`
    ),
    plan: polish(
      extractTaggedSection(assistantMessage, ["plan", "fix", "solution", "resolution", "approach"]) ||
        (classifiedFiles.length
          ? `Patch ${classifiedFiles.map((f) => `${f.shortName} (${f.role})`).join(", ")} directly and keep neighboring behavior intact.`
          : "Isolate the failing check, patch the mismatch, and test the path.")
    ),
    succeeded: succeededStatus,
    successSummary: polish(
      succeededStatus === "yes"
        ? `Yes — Applied the fix${classifiedFiles.length ? ` across ${classifiedFiles.length} file(s)` : ""} with no blocking errors.`
        : succeededStatus === "no"
        ? "Not yet — A blocker or failing check still needs attention."
        : "Patch drafted — Run a quick test to confirm the fix."
    ),
    consequences: polish(
      extractTaggedSection(assistantMessage, ["consequence", "impact", "side effect", "watch out"]) ||
        (classifiedFiles.length
          ? `Updates ${fileNamesList}. Callers now get consistent state without crashing.`
          : "Safe local fix with no breaking changes to other modules.")
    )
  };

  const implementationReport = {
    objective: polish(
      extractTaggedSection(assistantMessage, ["purpose", "objective", "goal", "mission"]) ||
        `Build the requested feature for ${projectName}: "${promptSnippet.slice(0, 140)}".`
    ),
    planAndWhy: polish(
      extractTaggedSection(assistantMessage, ["plan", "why", "approach", "architecture", "resolution"]) ||
        `Structured across ${classifiedFiles.length || "modular"} piece(s)${fileNamesList ? ` (${fileNamesList})` : ""} to stay decoupled and easy to debug.`
    ),
    result: polish(
      extractTaggedSection(assistantMessage, ["result", "outcome", "delivered", "implemented", "summary"]) ||
        firstSentences ||
        (classifiedFiles.length
          ? `Updated ${classifiedFiles.length} file(s): ${classifiedFiles.map((f) => f.shortName).join(", ")}.`
          : "Completed the requested implementation.")
    ),
    consequences: polish(
      extractTaggedSection(assistantMessage, ["consequence", "impact", "next", "note"]) ||
        (classifiedFiles.length
          ? `Touches ${fileNamesList} in ${projectName}. Existing workflows stay intact.`
          : "Zero breaking changes to existing project code.")
    )
  };

  const defaultLessonTitle =
    responseType === "bug"
      ? `Check ${classifiedFiles[0]?.shortName || "runtime"} state early`
      : `Keep ${classifiedFiles[0]?.shortName || projectName} modules focused`;

  const extractedLesson = extractTaggedSection(assistantMessage, ["lesson", "takeaway", "remember", "rule"]);

  const lessonsLearned = [
    {
      id: `lesson-${Date.now()}`,
      slug: slugify(extractedLesson || defaultLessonTitle),
      title: polish(extractedLesson ? extractedLesson.slice(0, 72) : defaultLessonTitle),
      summary: polish(
        extractedLesson ||
          (responseType === "bug"
            ? `Verify state assumptions in ${fileNamesList || "this flow"} upfront so mismatches fail fast.`
            : `Keep UI state separate from core logic in ${fileNamesList || projectName} for faster edits.`)
      ),
      why:
        responseType === "bug"
          ? "Stops the same bug class from returning across projects."
          : "Lets future AI edits change one piece without breaking others.",
      howToApply:
        responseType === "bug"
          ? `Check ${fileNamesList || "the affected module"} inputs and run a smoke test after edits.`
          : `Reuse the same pattern from ${fileNamesList || "this turn"} on similar features.`,
      memoryType: responseType === "bug" ? "feedback" : "project",
      confirmed: false
    }
  ];

  const baseDebrief = {
    id: `debrief-${Date.now()}`,
    createdAt: new Date().toISOString(),
    responseType,
    persona,
    tldrHeadline,
    realWorldAnalogy,
    visualFlow,
    bugReport,
    implementationReport,
    lessonsLearned,
    touchedFiles: classifiedFiles
  };

  return ensureDebriefEnriched(baseDebrief, {
    lastUserPrompt: userPrompt,
    lastAssistantMessage: assistantMessage,
    lastCommandExitZero
  });
}

function extractTaggedSection(text, keywords) {
  if (!text) return "";
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lower = line.toLowerCase();
    for (const kw of keywords) {
      if (
        lower.startsWith(`**${kw}`) ||
        lower.startsWith(`### ${kw}`) ||
        lower.startsWith(`## ${kw}`) ||
        lower.startsWith(`- **${kw}`) ||
        lower.startsWith(`${kw}:`)
      ) {
        const inline = line.replace(/^[-*#\s]*\*\*[^*]+\*\*[:\s-]*/i, "").replace(/^[^:]+:\s*/, "").trim();
        if (inline.length > 20) return cleanMarkdownText(inline);
        const nextLines = lines
          .slice(i + 1, i + 4)
          .map((l) => l.trim())
          .filter(Boolean)
          .join(" ");
        if (nextLines.length > 15) return cleanMarkdownText(nextLines);
      }
    }
  }
  return "";
}

// ============================================================================
// RUNG 3: Standalone Discardable HTML Artifact Generator
// ============================================================================

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ----------------------------------------------------------------------------
// Story 6.3 — X-Ray dual-coding helpers (Plain STE-80 <-> Tech).
// The panel pre-binds both representations and swaps them with CSS only; the
// standalone HTML export (Story 6.6) reuses this exact markup contract, and
// Story 6.4 reuses collectXrayTechTokens() for the SVG node inspector.
// Raw X-Ray text is escaped BEFORE any .sym badge wrapping (C8). Tokens are
// matched against the already-escaped string, so a token can never re-match
// inside badge markup that a previous pass produced.
// ----------------------------------------------------------------------------
function clipXrayHeadline(rawText, maxWords = 0) {
  const text = String(rawText ?? "").trim();
  const limit = Number(maxWords) || 0;
  if (limit <= 0) return text;
  const words = text.split(/\s+/);
  if (words.length <= limit) return text;
  return `${words.slice(0, limit).join(" ")}…`;
}

function escapeRegExpLiteral(text) {
  return String(text ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Collect the technical tokens that become .sym badges in Tech mode.
 * Sources: the OQ-5 xray.tech payload (symbols, paths, commands, exit codes)
 * plus the turn's touched files, so Tech stays useful on older payloads.
 */
export function collectXrayTechTokens(debrief = {}) {
  const source = debrief && typeof debrief === "object" ? debrief : {};
  const tech = source.xray && typeof source.xray === "object" ? source.xray.tech || {} : {};
  const tokens = [];
  for (const key of ["symbols", "paths", "commands"]) {
    if (!Array.isArray(tech[key])) continue;
    for (const value of tech[key]) tokens.push(String(value || ""));
  }
  if (Array.isArray(tech.exitCodes)) {
    for (const code of tech.exitCodes) tokens.push(`exit ${code}`);
  }
  if (Array.isArray(source.touchedFiles)) {
    for (const file of source.touchedFiles) {
      if (typeof file === "string") tokens.push(file);
      else if (file && typeof file === "object") tokens.push(file.path || file.file || file.shortName || "");
    }
  }
  return Array.from(new Set(tokens.map((token) => token.trim()).filter((token) => token.length >= 2)));
}

/**
 * Tech representation: escape the raw string first, then wrap the already
 * escaped technical tokens in <span class="sym"> badges (C8).
 */
export function renderXrayTechHtml(rawText, tokens = [], { maxWords = 0 } = {}) {
  const safe = escapeHtml(clipXrayHeadline(rawText, maxWords));
  const escapedTokens = Array.from(
    new Set(
      (Array.isArray(tokens) ? tokens : [])
        .map((token) => String(token || "").trim())
        .filter((token) => token.length >= 2)
        .map((token) => escapeHtml(token))
    )
  ).sort((a, b) => b.length - a.length);
  if (!safe || escapedTokens.length === 0) return safe;
  const pattern = new RegExp(`(${escapedTokens.map(escapeRegExpLiteral).join("|")})`, "g");
  let html = "";
  let lastIndex = 0;
  for (const match of safe.matchAll(pattern)) {
    html += safe.slice(lastIndex, match.index);
    html += `<span class="sym">${match[0]}</span>`;
    lastIndex = match.index + match[0].length;
  }
  return html + safe.slice(lastIndex);
}

/**
 * Pre-bind both representations into one markup string. `tech` falls back to
 * `plain` so Tech mode is never blank on legacy payloads. The result keeps the
 * panel's .xray-dual / .xray-plain / .xray-tech contract so the HTML export can
 * reuse the same CSS-only swap.
 */
export function buildXrayDualCodedMarkup({ plain = "", tech = "", tokens = [], maxWords = 0 } = {}) {
  const plainRaw = String(plain ?? "").trim();
  const techRaw = String(tech ?? "").trim() || plainRaw;
  return (
    `<span class="xray-dual">` +
    `<span class="xray-plain">${escapeHtml(clipXrayHeadline(plainRaw, maxWords))}</span>` +
    `<span class="xray-tech">${renderXrayTechHtml(techRaw, tokens, { maxWords })}</span>` +
    `</span>`
  );
}

const EXPORT_GRAMMAR_LABELS = Object.freeze({
  sequence: "Sequence",
  "flow-diff": "Change Flow",
  "subway-map": "Subway Map",
  "before-after": "Before → After",
  "decision-tree": "Decision Tree"
});

const EXPORT_WAITING_ICONS = Object.freeze({
  choice: "🗳️",
  action: "⚡",
  reply: "💬",
  blocked: "⛔",
  none: "✅"
});

// Story 7.3 — display labels for the Stage 2 missing-plugin HTML fallback.
const EXPORT_PLUGIN_LABELS = Object.freeze({
  excalidraw: "Excalidraw",
  visualize: "Interactive Gen UI",
  vectorcraft: "VectorCraft",
  designcraft: "DesignCraft"
});

/**
 * Story 7.3 (AD-17) — resolve the 3-column Stage 2 deep explanation content.
 * A matched concept's `stage2` wins; when `conceptSlug` is null (powerup-dock
 * fallback) or unmatched, synthesize from the debrief's plan/result/consequences
 * summary at zero LLM cost. Every column always carries a readable sentence.
 */
export function buildStage2FallbackColumns(debrief, concept = null) {
  const d = debrief || {};
  const isBug = d.responseType === "bug";
  const report = isBug ? d.bugReport || {} : d.implementationReport || {};
  const planText = String(report.planAndWhy || report.plan || "").trim();
  const resultText = String(report.result || report.successSummary || "").trim();
  const consequencesText = String(report.consequences || "").trim();
  const auditReasons = (Array.isArray(d.uncertaintyAudit) ? d.uncertaintyAudit : [])
    .map((u) => String(u?.reason || "").trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" ");
  const files = (Array.isArray(d.touchedFiles) ? d.touchedFiles : [])
    .map((f) => String(f?.path || f?.file || f || "").trim())
    .filter(Boolean)
    .slice(0, 4);

  const conceptStage2 = concept?.stage2 || {};
  const howItWorks =
    String(conceptStage2.howItWorks || "").trim() ||
    planText ||
    String(d.tldrHeadline || "").trim() ||
    "This turn changed the codebase. Read the plan card below for the step-by-step flow.";
  const keyTradeOff =
    String(conceptStage2.keyTradeOff || "").trim() ||
    consequencesText ||
    auditReasons ||
    "No explicit trade-off was recorded for this turn. Check the Watch Out audit rows below.";
  const inYourCodebase =
    String(conceptStage2.inYourCodebase || "").trim() ||
    (files.length > 0
      ? `Start with these touched files: ${files.join(", ")}. ${resultText}`.trim()
      : resultText || "No files were recorded for this turn. Use the diagram below to locate the change.");

  return { howItWorks, keyTradeOff, inYourCodebase };
}

function vcSafeDomId(raw, fallback = "item") {
  const cleaned = String(raw || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return cleaned || fallback;
}

function vcParseFileLineRef(anchorOrPath, fallbackLine = 1) {
  if (!anchorOrPath) return null;
  let filePath = "";
  let line = Number.isSafeInteger(Number(fallbackLine)) && Number(fallbackLine) >= 1 ? Number(fallbackLine) : 1;
  if (typeof anchorOrPath === "string") {
    const trimmed = anchorOrPath.trim();
    if (!trimmed) return null;
    const colonIdx = trimmed.lastIndexOf(":");
    if (colonIdx > 0) {
      const cand = Number(trimmed.slice(colonIdx + 1));
      if (Number.isSafeInteger(cand) && cand >= 1) {
        filePath = trimmed.slice(0, colonIdx);
        line = cand;
      } else {
        filePath = trimmed;
      }
    } else {
      filePath = trimmed;
    }
  } else if (typeof anchorOrPath === "object") {
    filePath = typeof anchorOrPath.filePath === "string" ? anchorOrPath.filePath.trim() : "";
    const rawLine = Number(anchorOrPath.line);
    if (Number.isSafeInteger(rawLine) && rawLine >= 1) line = rawLine;
    if (!filePath && typeof anchorOrPath.ref === "string" && anchorOrPath.ref.trim()) {
      return vcParseFileLineRef(anchorOrPath.ref.trim(), line);
    }
  }
  if (!filePath) return null;
  return { filePath, line, ref: `${filePath}:${line}` };
}

function vcBuildFileLinkHtml(anchorOrPath, extraClass = "") {
  const parsed = vcParseFileLineRef(anchorOrPath);
  if (!parsed) return "";
  const cls = extraClass ? `vc-file-link ${extraClass}` : "vc-file-link";
  return `<button type="button" class="${escapeHtml(cls)}" data-file-ref="${escapeHtml(parsed.ref)}" data-file-path="${escapeHtml(parsed.filePath)}" data-line="${parsed.line}" aria-label="${escapeHtml(`Copy and jump to ${parsed.ref}`)}">${escapeHtml(parsed.ref)}</button>`;
}

function normalizeExportViewState(rawViewState) {
  const src = rawViewState && typeof rawViewState === "object" && !Array.isArray(rawViewState) ? rawViewState : {};
  const validNotches = ["plain-why", "concrete-flow", "exact-code"];
  const notchId = validNotches.includes(src.notchId) ? src.notchId : "plain-why";
  const rawSel = src.selection && typeof src.selection === "object" && !Array.isArray(src.selection) ? src.selection : {};
  const filePath = typeof rawSel.filePath === "string" && rawSel.filePath.trim() ? rawSel.filePath.trim() : null;
  const nodeId = typeof rawSel.nodeId === "string" && rawSel.nodeId.trim() ? rawSel.nodeId.trim() : null;
  const activeEdgeId = typeof src.activeEdgeId === "string" && src.activeEdgeId.trim() ? src.activeEdgeId.trim() : null;
  const focalView = typeof src.focalView === "string" && src.focalView.trim() ? src.focalView.trim() : "overview";
  const openDrawer = src.openDrawer === "curator" || src.openDrawer === "explain" ? src.openDrawer : null;
  return {
    expanded: Boolean(src.expanded),
    focalView,
    notchId,
    selection: { filePath, nodeId },
    activeEdgeId,
    openDrawer
  };
}

function buildExportWideBriefPayload(panelState, d, diagram, viewState) {
  const ov = panelState?.repoOverview && typeof panelState.repoOverview === "object" ? panelState.repoOverview : null;
  const repoName = String(ov?.repoName || panelState?.projectName || "Workspace").trim() || "Workspace";
  const anchorLabel = String(
    ov?.anchorLabel ||
      (ov?.branch && ov?.shortHash ? `${ov.branch} · ${ov.shortHash}` : "") ||
      ov?.branch ||
      "Offline snapshot"
  ).trim();

  const rawCi = panelState?.changeInspector && typeof panelState.changeInspector === "object" ? panelState.changeInspector : null;
  let changeInspector;
  if (rawCi && rawCi.notches && typeof rawCi.notches === "object") {
    changeInspector = rawCi;
  } else {
    const diagNodes = Array.isArray(diagram?.nodes) ? diagram.nodes : [];
    const diagEdges = Array.isArray(diagram?.edges) ? diagram.edges : [];
    const touched = Array.isArray(d?.touchedFiles) ? d.touchedFiles : [];
    const nodes = diagNodes.slice(0, 16).map((n, idx) => {
      const fp = String(n?.file || touched[idx]?.path || touched[idx]?.shortName || "").trim();
      const anchor = fp ? { filePath: fp, line: 1, ref: `${fp}:1`, symbol: n?.techLabel || null } : null;
      return {
        id: String(n?.id || `n${idx + 1}`),
        index: idx + 1,
        label: String(n?.label || fp || `Step ${idx + 1}`),
        sublabel: String(n?.sublabel || n?.role || ""),
        filePath: fp,
        symbol: String(n?.techLabel || ""),
        role: String(n?.role || "Component"),
        status: String(n?.status || "modified"),
        risk: String(n?.risk || "low"),
        added: 0,
        deleted: 0,
        anchor
      };
    });
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const edges = diagEdges
      .filter((e) => e && nodeById.has(String(e.from)) && nodeById.has(String(e.to)))
      .map((e, idx) => ({
        id: String(e.id || `e${idx + 1}`),
        stepNumber: Number(e.stepNumber) || idx + 1,
        from: String(e.from),
        to: String(e.to),
        verb: String(e.label || "connects"),
        kind: "sequence",
        anchor: nodeById.get(String(e.from))?.anchor || null
      }));
    const exactFiles = touched
      .map((f, idx) => {
        const fp = typeof f === "string" ? f : String(f?.path || f?.file || f?.shortName || "").trim();
        if (!fp) return null;
        return {
          filePath: fp,
          nodeId: nodes.find((n) => n.filePath === fp)?.id || null,
          status: "modified",
          existsOnDisk: true,
          isBinary: false,
          added: 0,
          removed: 0,
          anchor: { filePath: fp, line: 1, ref: `${fp}:1` },
          hunks: [
            {
              newStart: 1,
              firstChangedLine: 1,
              context: typeof f === "object" && f?.role ? String(f.role) : "",
              anchor: { filePath: fp, line: 1, ref: `${fp}:1` },
              lines: [
                {
                  type: "context",
                  newLine: 1,
                  text: typeof f === "object" && f?.intent ? String(f.intent) : `Referenced in ${fp}`
                }
              ],
              truncated: false
            }
          ]
        };
      })
      .filter(Boolean);
    const plainSummaryBullets = Array.isArray(d?.xray?.plain?.summaryBullets) && d.xray.plain.summaryBullets.length > 0
      ? d.xray.plain.summaryBullets
      : [d?.implementationReport?.objective, d?.implementationReport?.planAndWhy, d?.implementationReport?.result].filter(Boolean);
    const bullets = plainSummaryBullets.slice(0, 5).map((txt, idx) => {
      const targetNode = nodes[idx] || nodes[0] || null;
      const targetFile = exactFiles[idx] || exactFiles[0] || null;
      const anchor = targetNode?.anchor || targetFile?.anchor || null;
      return {
        id: `b${idx + 1}`,
        kind: idx === 0 ? "purpose" : "change",
        label: targetNode?.label || `Point ${idx + 1}`,
        text: String(txt || ""),
        anchor,
        relatedFiles: anchor ? [anchor.filePath] : [],
        relatedNodeIds: targetNode ? [targetNode.id] : []
      };
    });
    changeInspector = {
      schemaVersion: 1,
      mode: nodes.length > 0 || exactFiles.length > 0 ? "fallback" : "empty",
      badge: { kind: "snapshot", label: ov?.branch ? `${ov.branch} snapshot` : "Snapshot" },
      freshness: d?.freshness || ov?.freshness || { status: "live", stale: false },
      defaultSelection: {
        filePath: nodes[0]?.filePath || exactFiles[0]?.filePath || null,
        nodeId: nodes[0]?.id || null
      },
      notches: {
        plainWhy: {
          label: "Plain Why",
          headline: String(d?.xray?.plain?.headline || d?.tldrHeadline || "Summary of recent changes."),
          bullets
        },
        concreteFlow: {
          label: "Concrete Flow",
          maxSidebarNodes: 6,
          totalFilesChanged: Math.max(nodes.length, exactFiles.length),
          overflowCount: 0,
          nodes,
          edges
        },
        exactCode: {
          label: "Exact Code",
          files: exactFiles
        }
      }
    };
  }

  const rawStudyGuide = panelState?.studyGuide && typeof panelState.studyGuide === "object" ? panelState.studyGuide : null;
  const cards = Array.isArray(rawStudyGuide?.cards) ? rawStudyGuide.cards : [];
  const studyGuide = {
    isEmpty: cards.length === 0,
    emptyMessage:
      typeof rawStudyGuide?.emptyMessage === "string" && rawStudyGuide.emptyMessage.trim()
        ? rawStudyGuide.emptyMessage.trim()
        : STUDY_GUIDE_EMPTY_STATE_COPY,
    cards
  };
  const mutedStudyConcepts = Array.isArray(panelState?.mutedStudyConcepts)
    ? panelState.mutedStudyConcepts.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim())
    : Array.isArray(rawStudyGuide?.mutedConceptIds)
      ? rawStudyGuide.mutedConceptIds.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim())
      : [];

  const selection = {
    filePath: viewState.selection.filePath || changeInspector?.defaultSelection?.filePath || null,
    nodeId: viewState.selection.nodeId || changeInspector?.defaultSelection?.nodeId || null
  };

  return {
    repoOverview: {
      repoName,
      anchorLabel,
      branch: ov?.branch || null,
      shortHash: ov?.shortHash || null,
      summary: String(ov?.summary || "").trim()
    },
    changeInspector,
    studyGuide,
    mutedStudyConcepts,
    viewState: {
      ...viewState,
      selection
    }
  };
}

export function generateStandaloneHtmlArtifact(panelState, options = {}) {
  const d = ensureDebriefEnriched(panelState?.currentDebrief || createWelcomeDebrief(panelState?.projectName || "Workspace"), panelState);
  const isBug = d.responseType === "bug";
  const metrics = d.ste100Metrics || computeSte100Metrics(d);
  const diagram = d.diagram || buildDefaultDiagram(d);
  const grammar = String(diagram.grammar || "subway-map");
  const grammarLabel = EXPORT_GRAMMAR_LABELS[grammar] || "Subway Map";
  const scenes = Array.isArray(d.explainerScenes) ? d.explainerScenes : [];
  const scriptText = buildPlainTextScript(scenes);
  const xrayTokens = collectXrayTechTokens(d);
  const choices = Array.isArray(d.choices) ? d.choices : [];
  const microBlocks = Array.isArray(d.microBlocks) ? d.microBlocks : [];
  const lessons = Array.isArray(d.lessonsLearned) ? d.lessonsLearned : [];
  const proofs = Array.isArray(d.proofClaims) ? d.proofClaims : [];
  const checks = Array.isArray(d.verificationChecklist) ? d.verificationChecklist : [];
  const verifiedCount = proofs.filter((p) => p.status === "verified").length;
  const unverifiedCount = proofs.filter((p) => p.status === "unverified").length;
  const checksLeft = checks.filter((c) => !c.checked).length;
  const verdict = d.verdict || (isBug ? "Solved" : "Built");
  const waiting = d.waitingOnYou && typeof d.waitingOnYou === "object"
    ? d.waitingOnYou
    : { state: "none", label: "All Clear", prompt: "", chips: [] };
  const waitingState = ["choice", "action", "reply", "blocked", "none"].includes(waiting.state) ? waiting.state : "none";
  const waitingChips = waitingState === "none" ? [] : Array.isArray(waiting.chips) ? waiting.chips : [];
  const techProofLines = Array.isArray(d.xray?.tech?.proofLines) ? d.xray.tech.proofLines.map(String) : [];

  // Story 17.2 — normalize wide-stage brief data & continuity viewState.
  const normalizedViewState = normalizeExportViewState(options?.viewState);
  const wideBrief = buildExportWideBriefPayload(panelState, d, diagram, normalizedViewState);

  // Story 6.6 & 17.2 — the DATA payload carries the 5-grammar diagram spec,
  // Canvas tour scenes, touched files, waiting strip, plus VibeCompass wide
  // brief payloads (repoOverview, changeInspector, studyGuide, viewState) so
  // every export interaction stays local: zero RPC, zero external URLs. `<`
  // stays escaped as \u003c (C8/XSS contract).
  const payloadJson = JSON.stringify({
    diagram,
    scenes,
    touchedFiles: d.touchedFiles || [],
    waiting,
    repoOverview: wideBrief.repoOverview,
    changeInspector: wideBrief.changeInspector,
    studyGuide: wideBrief.studyGuide,
    mutedStudyConcepts: wideBrief.mutedStudyConcepts,
    viewState: wideBrief.viewState
  }).replace(/</g, "\\u003c");

  // Dual-coded X-Ray helper — the same buildXrayDualCodedMarkup contract the
  // panel binds live (Story 6.3), pre-bound here so the export toggle is a
  // single body[data-xray-mode] attribute write.
  const dual = (plain, tech, maxWords = 0) =>
    buildXrayDualCodedMarkup({ plain, tech, tokens: xrayTokens, maxWords });

  const verdictCls =
    verdict === "Blocked" ? "bug" : verdict === "Solved" || verdict === "Built" ? "ok" : verdict === "Planned" ? "warn" : "impl";
  const verifyCls = unverifiedCount > 0 ? "bug" : checksLeft > 0 ? "warn" : "ok";
  const verifyText =
    unverifiedCount > 0
      ? `${verifiedCount} verified · ${unverifiedCount} unverified`
      : checksLeft > 0
      ? `${verifiedCount} verified · ${checksLeft} check${checksLeft === 1 ? "" : "s"} left`
      : `${verifiedCount} verified`;

  // Story 7.3 (AD-17) — mandatory missing-plugin Stage 2 HTML fallback. When
  // export_html receives { conceptSlug, targetPlugin }, render the stage2-popout
  // shell: header, amber missing-banner + Install CTA, floating telemetry pill,
  // and the 3-column deep explanation grid. Offline artifact: the Install CTA
  // reveals a local note instead of dispatching ui/message (zero RPC, C1/C3).
  const requestedPlugin = String(options?.targetPlugin || "").trim().toLowerCase();
  const stage2TargetPlugin = VALID_TARGET_PLUGINS.includes(requestedPlugin) ? requestedPlugin : null;
  let stage2Markup = "";
  if (stage2TargetPlugin) {
    const conceptSlug = options?.conceptSlug ? String(options.conceptSlug) : null;
    const concepts = Array.isArray(d.concepts) ? d.concepts : [];
    const matchedConcept = conceptSlug ? concepts.find((c) => c.slug === conceptSlug) || null : null;
    const columns = buildStage2FallbackColumns(d, matchedConcept);
    const pluginLabel = EXPORT_PLUGIN_LABELS[stage2TargetPlugin];
    const stage2Title = matchedConcept?.label || d.tldrHeadline || "Stage 2 Deep Dive";
    const stage2Cards = [
      { k: "How It Works", v: columns.howItWorks, cls: "how" },
      { k: "Key Trade-off", v: columns.keyTradeOff, cls: "trade" },
      { k: "In Your Codebase", v: columns.inYourCodebase, cls: "code" }
    ];
    stage2Markup = `
  <section class="stage2-popout" id="stage2Popout" role="region" aria-label="Stage 2 deep dive fallback for ${escapeHtml(pluginLabel)}">
    <div class="stage2-header">
      <h2 class="stage2-title">🔬 ${escapeHtml(stage2Title)}</h2>
      <span class="pill target-tag">${escapeHtml(pluginLabel)}</span>
      <span class="pill warn">Built-in HTML fallback</span>
    </div>
    <div class="missing-banner" id="missingBanner" role="status" aria-live="polite">
      <span class="missing-text">⚠️ <strong>${escapeHtml(pluginLabel)}</strong> is not installed. This 3-column explainer is your built-in Stage 2 fallback.</span>
      <button class="btn install-cta" id="btnInstallPluginExport" type="button" aria-label="Install ${escapeHtml(stage2TargetPlugin)} plugin">Install ${escapeHtml(stage2TargetPlugin)}</button>
      <span class="install-offline-note" id="installOfflineNote" hidden>Offline export — install ${escapeHtml(stage2TargetPlugin)} from the live panel or the ZCode plugin marketplace.</span>
    </div>
    <div class="stage2-stage">
      <span class="telemetry-pill" id="stage2TelemetryPill" role="status" aria-label="Export telemetry">${escapeHtml(verdict)} · ${escapeHtml(verifyText)} · 📖 ~${metrics.estimatedReadSeconds}s · Clarity ${metrics.score}%</span>
      <div class="stage2-deep-grid">
      ${stage2Cards
        .map(
          (c) => `<div class="stage2-deep-card ${c.cls}"><h3>${escapeHtml(c.k)}</h3><div>${escapeHtml(c.v)}</div></div>`
        )
        .join("\n      ")}
      </div>
    </div>
  </section>
`;
  }

  const timestamp = d.createdAt
    ? new Date(d.createdAt).toISOString().slice(11, 16)
    : "Latest Turn";

  // Story 17.2 — Build VibeCompass Wide-Stage Browser Brief (#vcWideBrief)
  const vcNotchId = wideBrief.viewState.notchId;
  const vcNotches = wideBrief.changeInspector?.notches || {};
  const vcPlainWhy = vcNotches.plainWhy || {};
  const vcConcreteFlow = vcNotches.concreteFlow || {};
  const vcExactCode = vcNotches.exactCode || {};
  const vcFreshness = wideBrief.changeInspector?.freshness || d.freshness || { status: "live" };
  const vcFreshStatus = ["live", "stale", "degraded"].includes(vcFreshness.status) ? vcFreshness.status : "live";
  const vcFreshText = vcFreshStatus === "stale" ? "Edited on disk" : vcFreshStatus === "degraded" ? "Can't verify" : "Live on disk";
  const vcBullets = Array.isArray(vcPlainWhy.bullets) ? vcPlainWhy.bullets.slice(0, 5) : [];
  const vcBulletsMarkup = vcBullets.length > 0
    ? vcBullets
        .map((b, idx) => {
          const bLabel = String(b?.label || `Change ${idx + 1}`).trim();
          const bText = String(b?.text || "").trim();
          const bAnchorHtml = b?.anchor ? vcBuildFileLinkHtml(b.anchor, "vc-bullet-anchor") : "";
          return `<li class="vc-bullet-item"><span class="vc-bullet-label">${escapeHtml(bLabel)}</span><span class="vc-bullet-text">${escapeHtml(bText)}</span>${bAnchorHtml}</li>`;
        })
        .join("\n          ")
    : `<li class="vc-bullet-item"><span class="vc-bullet-text">No file-level bullets recorded for this snapshot.</span></li>`;

  const vcExactFiles = Array.isArray(vcExactCode.files) ? vcExactCode.files.slice(0, 24) : [];
  const vcCodeProofMarkup = vcExactFiles.length > 0
    ? vcExactFiles
        .map((file, fileIdx) => {
          const fp = String(file?.filePath || "").trim();
          const snippetId = `vcSnippet_${vcSafeDomId(fp, `file_${fileIdx}`)}`;
          const anchorHtml = file?.existsOnDisk !== false
            ? vcBuildFileLinkHtml(file?.anchor || (fp ? { filePath: fp, line: 1 } : null), "vc-code-file-link")
            : `<span class="vc-code-file-name">${escapeHtml(fp || "Removed file")}</span>`;
          const added = Number.isFinite(Number(file?.added)) ? Number(file.added) : 0;
          const removed = Number.isFinite(Number(file?.removed)) ? Number(file.removed) : 0;
          let bodyHtml = "";
          if (file?.existsOnDisk === false) {
            bodyHtml = `<p class="vc-code-note">Removed from disk — no live line link.</p>`;
          } else if (file?.isBinary) {
            bodyHtml = `<p class="vc-code-note">Binary file — line preview unavailable.</p>`;
          } else {
            const hunks = Array.isArray(file?.hunks) ? file.hunks.slice(0, 6) : [];
            if (hunks.length === 0) {
              bodyHtml = `<p class="vc-code-note">No line hunks captured for this file.</p>`;
            } else {
              bodyHtml = hunks
                .map((h) => {
                  const fallbackLine = Number.isSafeInteger(Number(h?.firstChangedLine)) && Number(h.firstChangedLine) >= 1
                    ? Number(h.firstChangedLine)
                    : Number.isSafeInteger(Number(h?.newStart)) && Number(h.newStart) >= 1
                      ? Number(h.newStart)
                      : 1;
                  const hAnchor = vcBuildFileLinkHtml(h?.anchor || (fp ? { filePath: fp, line: fallbackLine } : null), "vc-code-hunk-link");
                  const ctxText = typeof h?.context === "string" && h.context.trim()
                    ? `<span class="vc-code-context">${escapeHtml(h.context.trim())}</span>`
                    : "";
                  const lines = Array.isArray(h?.lines) ? h.lines.slice(0, 24) : [];
                  const linesHtml = lines
                    .map((ln) => {
                      const kind = ln?.type === "add" || ln?.type === "del" ? ln.type : "context";
                      const lineCls = kind === "add" ? "vc-code-line is-added" : kind === "del" ? "vc-code-line is-removed" : "vc-code-line is-context";
                      const sign = kind === "add" ? "+" : kind === "del" ? "-" : " ";
                      const num = kind === "del" ? ln?.oldLine || "" : ln?.newLine || ln?.oldLine || "";
                      return `<div class="${lineCls}"><span class="vc-code-num">${escapeHtml(String(num))}</span><span class="vc-code-sign">${sign}</span><span class="vc-code-text">${escapeHtml(String(ln?.text ?? ""))}</span></div>`;
                    })
                    .join("");
                  return `<div class="vc-code-hunk"><div class="vc-code-hunk-head">${hAnchor}${ctxText}</div><div class="vc-code-lines">${linesHtml}</div></div>`;
                })
                .join("");
            }
          }
          return `<section class="vc-code-file" id="${escapeHtml(snippetId)}" data-file-path="${escapeHtml(fp)}"><div class="vc-code-file-head">${anchorHtml}<span class="vc-code-meta">+${added} -${removed}</span></div>${bodyHtml}</section>`;
        })
        .join("\n          ")
    : `<p class="vc-empty-note">No code hunks captured for this snapshot.</p>`;

  const vcMutedSet = new Set(wideBrief.mutedStudyConcepts);
  const vcStudyCards = Array.isArray(wideBrief.studyGuide?.cards) ? wideBrief.studyGuide.cards : [];
  const vcStudyCardsMarkup = vcStudyCards.length > 0
    ? vcStudyCards
        .map((card, idx) => {
          const cid = String(card?.id || `concept-${idx + 1}`);
          const safeId = vcSafeDomId(cid, `concept_${idx}`);
          const isMuted = vcMutedSet.has(cid);
          const title = String(card?.title || card?.slug || "Concept");
          const category = String(card?.category || "").trim();
          const summary = String(card?.summary || "").trim();
          const inRepo = String(card?.inThisRepo || "").trim();
          const anchors = (Array.isArray(card?.anchors) ? card.anchors : []).slice(0, 3);
          const anchorsHtml = anchors.map((a) => vcBuildFileLinkHtml(a, "vc-concept-anchor")).filter(Boolean).join("");
          return `<article class="vc-concept-card${isMuted ? " is-muted" : ""}" id="vcConceptCard_${escapeHtml(safeId)}" data-concept-id="${escapeHtml(cid)}" data-muted="${isMuted ? "true" : "false"}">
            <div class="vc-concept-head">
              <div class="vc-concept-title-group">
                ${category ? `<span class="vc-concept-pill">${escapeHtml(category)}</span>` : ""}
                <h4 class="vc-concept-title">${escapeHtml(title)}</h4>
              </div>
              <button type="button" class="vc-mute-btn" data-concept-id="${escapeHtml(cid)}" aria-pressed="${isMuted ? "true" : "false"}">${isMuted ? "Show again" : "Already know this"}</button>
            </div>
            <div class="vc-concept-body"${isMuted ? " hidden style=\"display:none\"" : ""}>
              ${summary ? `<p class="vc-concept-summary">${escapeHtml(summary)}</p>` : ""}
              ${inRepo ? `<p class="vc-concept-repo">${escapeHtml(inRepo)}</p>` : ""}
              ${anchorsHtml ? `<div class="vc-concept-anchors">${anchorsHtml}</div>` : ""}
            </div>
          </article>`;
        })
        .join("\n        ")
    : `<p class="vc-empty-note" id="vcStudyGuideEmptyNote">${escapeHtml(wideBrief.studyGuide.emptyMessage)}</p>`;

  const vcWideBriefMarkup = `
  <section class="vc-wide-shell" id="vcWideBrief" role="region" aria-label="Workspace wide brief">
    <header class="vc-wide-header" id="vcWideHeader">
      <div class="vc-wide-identity">
        <div class="vc-wide-badges">
          <span class="vc-snapshot-badge" id="vcOfflineBadge">Offline snapshot</span>
          <span class="vc-anchor-pill">${escapeHtml(wideBrief.repoOverview.anchorLabel)}</span>
          <span class="vc-freshness-pill is-${escapeHtml(vcFreshStatus)}" id="vcFreshnessPill">${escapeHtml(vcFreshText)}</span>
        </div>
        <h2 class="vc-wide-title" id="vcWideTitle">${escapeHtml(wideBrief.repoOverview.repoName)} — Workspace Brief</h2>
        ${wideBrief.repoOverview.summary ? `<p class="vc-wide-summary">${escapeHtml(wideBrief.repoOverview.summary)}</p>` : ""}
      </div>
      <div class="vc-zoom-dial" id="vcZoomDial" role="radiogroup" aria-label="Detail level">
        <button type="button" class="vc-zoom-notch" id="vcZoomPlainWhy" role="radio" data-notch="plain-why" aria-checked="${vcNotchId === "plain-why" ? "true" : "false"}" tabindex="${vcNotchId === "plain-why" ? "0" : "-1"}">Plain Why</button>
        <button type="button" class="vc-zoom-notch" id="vcZoomConcreteFlow" role="radio" data-notch="concrete-flow" aria-checked="${vcNotchId === "concrete-flow" ? "true" : "false"}" tabindex="${vcNotchId === "concrete-flow" ? "0" : "-1"}">Concrete Flow</button>
        <button type="button" class="vc-zoom-notch" id="vcZoomExactCode" role="radio" data-notch="exact-code" aria-checked="${vcNotchId === "exact-code" ? "true" : "false"}" tabindex="${vcNotchId === "exact-code" ? "0" : "-1"}">Exact Code</button>
      </div>
    </header>

    <div class="vc-wide-grid" id="vcWideGrid">
      <div class="vc-wide-primary" id="vcWidePrimary">
        <div class="vc-notch-panel" id="vcNotchPanelPlainWhy" data-notch-panel="plain-why"${vcNotchId === "plain-why" ? "" : " hidden style=\"display:none\""}>
          <h3 class="vc-section-heading">Why it changed</h3>
          <p class="vc-plain-headline" id="vcPlainWhyHeadline">${escapeHtml(String(vcPlainWhy.headline || d.tldrHeadline || ""))}</p>
          <ul class="vc-bullets" id="vcPlainWhyBullets">
          ${vcBulletsMarkup}
          </ul>
        </div>

        <div class="vc-notch-panel" id="vcNotchPanelConcreteFlow" data-notch-panel="concrete-flow"${vcNotchId === "concrete-flow" ? "" : " hidden style=\"display:none\""}>
          <div class="vc-flow-head">
            <h3 class="vc-section-heading">Concrete flow map</h3>
            <span class="vc-flow-meta">${escapeHtml(String(Array.isArray(vcConcreteFlow.nodes) ? vcConcreteFlow.nodes.length : 0))} item(s)</span>
          </div>
          <div class="vc-flow-canvas is-${escapeHtml(vcFreshStatus)}" id="vcFlowCanvasWrap" data-freshness-state="${escapeHtml(vcFreshStatus)}">
            <svg id="vcFlowCanvasSvg" class="vc-flow-canvas-svg" viewBox="0 0 760 220" role="group" aria-label="Interactive flow map — select a node or arrow to inspect"></svg>
          </div>
          <p class="vc-flow-hint">Click or press Enter on any box or numbered arrow to inspect its role and code link.</p>
        </div>

        <div class="vc-notch-panel" id="vcNotchPanelExactCode" data-notch-panel="exact-code"${vcNotchId === "exact-code" ? "" : " hidden style=\"display:none\""}>
          <h3 class="vc-section-heading">Code proof</h3>
          <div class="vc-code-proof" id="vcCodeProofPane">
          ${vcCodeProofMarkup}
          </div>
        </div>
      </div>

      <aside class="vc-wide-aside" id="vcWideAside" aria-label="Selection inspector and offline notes">
        <div class="vc-detail-card" id="vcNodeDetailCard" role="region" aria-label="Selected item details">
          <h3 class="vc-section-heading">Selected item</h3>
          <p class="vc-detail-body" id="vcNodeDetailBody">Select a flow box, arrow, or file link to inspect its role and jump to its code snippet.</p>
          <div class="vc-detail-anchors" id="vcNodeDetailAnchors"></div>
        </div>

        <div class="vc-feedback-card" id="vcLocalFeedbackCard">
          <h3 class="vc-section-heading">Local review notes</h3>
          <label class="vc-feedback-label" for="vcLocalNoteInput">Draft a note or question to bring back to ZCode</label>
          <textarea class="vc-note-input" id="vcLocalNoteInput" rows="3" placeholder="Add your review note or follow-up question…"></textarea>
          <div class="vc-feedback-actions">
            <button type="button" class="btn vc-copy-prompt-btn" id="vcCopyPromptBtn">Copy prompt for ZCode</button>
          </div>
          <pre class="vc-prompt-preview" id="vcPromptPreview" hidden style="display:none"></pre>
          <div class="vc-zcode-boundary" id="vcZcodeOnlyNote" role="note">
            <strong>Offline vs. live ZCode boundary:</strong> Zoom dial, flow map inspection, code proof, &lt;file&gt;:&lt;line&gt; jump &amp; copy, local Already know this card state, and prompt copy work offline here. Saving permanent lessons (<code>vibe_debrief_confirm_lesson</code>), live disk freshness refresh (<code>vibe_debrief_get_state</code>), live Explain this AI queries, and persistent <code>.zcode/</code> updates require live ZCode.
          </div>
        </div>
      </aside>
    </div>

    <div class="vc-study-guide-section" id="vcStudyGuideSection">
      <div class="vc-study-head">
        <h3 class="vc-section-heading">Project Study Guide</h3>
        <span class="vc-study-sub">Concepts anchored to real files in this project</span>
      </div>
      <div class="vc-study-guide-grid" id="vcStudyGuideGrid">
        ${vcStudyCardsMarkup}
      </div>
    </div>

    <div class="vc-offline-toast" id="vcOfflineToast" role="status" aria-live="polite" hidden style="display:none"></div>
  </section>
`;

  // Story 6.2 — Waiting On You strip (5 states). Offline export: chips select
  // locally and surface the prompt to send from the live panel; no ui/message.
  const waitingChipsMarkup = waitingChips
    .map((chip) => {
      const labelMarkup = dual(chip.label, chip.techLabel || chip.label);
      return `<button class="action-chip ${chip.primary ? "primary" : ""}" type="button" data-chip-id="${escapeHtml(chip.id)}" aria-pressed="false" title="${escapeHtml(chip.messagePrompt || chip.label)}">${labelMarkup}</button>`;
    })
    .join("\n        ");

  // Story 6.2 — composable choice-grid microBlock (34x4px trade-off bars).
  const choicesMarkup =
    microBlocks.includes("choices") && choices.length > 0
      ? choices
          .map((c) => {
            const plainSub = String(c.plainSubtext || "").trim();
            const techSub = String(c.techSubtext || "").trim() || plainSub;
            const subMarkup = plainSub || techSub ? dual(plainSub, techSub) : "";
            const barsMarkup = Array.isArray(c.tradeOffs) && c.tradeOffs.length
              ? `<div class="tradeoff-bars">${c.tradeOffs
                  .map(
                    (t) =>
                      `<span class="tbar"><span>${escapeHtml(t.label)}</span><span class="tbar-track"><span class="tbar-fill" style="width:${Math.min(100, Math.max(0, Number(t.score) || 0))}%"></span></span></span>`
                  )
                  .join("")}</div>`
              : "";
            const picked = Boolean(c.picked);
            return `<button class="choice-item ${picked ? "picked" : ""}" type="button" data-choice-id="${escapeHtml(c.id)}" data-choice-key="${escapeHtml(c.key)}" aria-pressed="${picked ? "true" : "false"}" aria-label="${escapeHtml(`Option ${c.key}: ${c.title}`)}"><span class="choice-key">${escapeHtml(c.key)}</span><span class="choice-text">${dual(c.title, c.title)}${subMarkup}${barsMarkup}</span></button>`;
          })
          .join("\n    ")
      : "";

  // Story 6.2/6.3 — proof pills (expandable proof-detail) + audit rows.
  const proofPillsMarkup = proofs
    .map((p, idx) => {
      const kind = p.status === "verified" ? "ok" : p.status === "unverified" ? "risk" : "info";
      const icon = p.status === "verified" ? "✅" : p.status === "unverified" ? "❌" : "ℹ️";
      const claimMarkup = dual(p.claim, techProofLines[idx] || (p.evidence ? `${p.claim} · ${p.evidence}` : p.claim));
      return `<button class="proof-pill ${kind}" type="button" data-proof-idx="${idx}" aria-expanded="false" aria-controls="proofDetail-${idx}" title="${escapeHtml(p.evidence || "")}">${icon} ${claimMarkup}</button>`;
    })
    .join("\n      ");

  const proofDetailsMarkup = proofs
    .map((p, idx) => {
      const plainDetail = p.detail || p.evidence || "No additional detail recorded.";
      const techDetail = [p.detail, p.evidence].filter(Boolean).join(" · ") || plainDetail;
      return `<div class="proof-detail" id="proofDetail-${idx}" role="region" aria-label="${escapeHtml(`Proof detail: ${p.claim}`)}">${dual(plainDetail, techDetail)}</div>`;
    })
    .join("\n      ");

  const auditRowsMarkup = (Array.isArray(d.uncertaintyAudit) ? d.uncertaintyAudit : [])
    .map(
      (u) =>
        `<div class="audit-row">⚠️ <strong>[${escapeHtml(String(u.riskLevel || "med").toUpperCase())}] ${escapeHtml(u.area)}:</strong> <span class="muted">${escapeHtml(u.reason)}</span></div>`
    )
    .join("\n      ");

  // Story 6.6 — lessons microBlock (static, no RPC needed offline).
  const lessonsMarkup =
    microBlocks.includes("lessons") && lessons.length > 0
      ? `<div class="box micro-block">
    <h3 style="margin:0 0 8px;">📚 Lessons Learned</h3>
    ${lessons
      .map(
        (l) =>
          `<div style="margin-bottom:8px;font-size:13px;">📖 <strong>${escapeHtml(l.title)}</strong><br><span class="muted">${escapeHtml(l.summary)}</span></div>`
      )
      .join("\n    ")}
  </div>`
      : "";

  // Story 6.5 — Canvas tour scene pills (jump to any scene, keyboard via
  // native button semantics + Arrow/Home/End roving tabindex).
  const scenePillsMarkup = scenes
    .map(
      (s, idx) =>
        `<button class="scene-pill ${idx === 0 ? "active" : ""}" type="button" data-scene-idx="${idx}" aria-pressed="${idx === 0 ? "true" : "false"}" tabindex="${idx === 0 ? "0" : "-1"}">${escapeHtml(s.title || `Scene ${idx + 1}`)}</button>`
    )
    .join("");

  // Story 6.5 — Honest unclear-box fallback in offline exports when confidence < 0.55 or rawQuote is present.
  const exportConfidence =
    typeof d.heuristicConfidence === "number" && !Number.isNaN(d.heuristicConfidence)
      ? d.heuristicConfidence
      : 1;
  const exportRawQuote = String(d.rawQuote || "").trim().slice(0, 280);
  const unclearMarkup =
    exportConfidence < 0.55 || exportRawQuote
      ? `<div class="micro-block unclear-box" id="microBlockUnclear" role="status" aria-live="polite">
    <div class="block-head"><strong class="unclear-title">⚠️ Unclear Reply — Honest Fallback</strong><span class="pill warn">${exportConfidence < 0.55 ? `Confidence ${Math.round(exportConfidence * 100)}%` : "Unclear"}</span></div>
    <div style="font-size:12.5px;margin-bottom:6px;">This turn was not confidently understood, so nothing here is claimed as verified.</div>
    ${exportRawQuote ? `<pre class="raw-quote" id="unclearRawQuote">${escapeHtml(exportRawQuote)}</pre>` : ""}
  </div>`
      : "";

  const cardData = isBug
    ? [
        { k: "1. What Was the Cause?", v: d.bugReport?.cause || "N/A", cls: "cause" },
        { k: "2. Fix Plan", v: d.bugReport?.plan || "N/A", cls: "plan" },
        { k: `3. Did It Succeed? (${String(d.bugReport?.succeeded || "yes").toUpperCase()})`, v: d.bugReport?.successSummary || "N/A", cls: "result" },
        { k: "4. Consequences", v: d.bugReport?.consequences || "N/A", cls: "impact" }
      ]
    : [
        { k: "1. Objective & Why It Matters", v: d.implementationReport?.objective || "N/A", cls: "plan" },
        { k: "2. Plan & Why This Way", v: d.implementationReport?.planAndWhy || "N/A", cls: "why" },
        { k: "3. Result", v: d.implementationReport?.result || "N/A", cls: "result" },
        { k: "4. Consequences", v: d.implementationReport?.consequences || "N/A", cls: "impact" }
      ];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>VibeCompass Snapshot · ${escapeHtml(panelState?.projectName || "Workspace")}</title>
  <style>
    :root {
      /* DESIGN.md Dark HUD tokens */
      --bg-app:#090d13; --bg-surface:#101620; --bg-panel:#121924; --bg-card:#182130; --bg-card-hover:#1e293b; --bg-elevated:#0d131c;
      --border:rgba(148,163,184,0.14); --border-strong:rgba(148,163,184,0.28); --border-subtle:#1e2738;
      --text-primary:#e7edf6; --text-secondary:#9aa9be; --text-muted:#69788e;
      --text-on-accent:#06121e;
      --accent:#38bdf8; --accent-soft:rgba(56,189,248,0.14); --accent-border:rgba(56,189,248,0.36);
      --fresh:#34d399; --fresh-soft:rgba(52,211,153,0.12); --fresh-stroke:rgba(52,211,153,0.44);
      --stale:#fbbf24; --stale-soft:rgba(251,191,36,0.12); --stale-stroke:rgba(251,191,36,0.52);
      --ok:#34d399; --ok-soft:rgba(52,211,153,0.13); --ok-border:rgba(52,211,153,0.36);
      --warn:#fbbf24; --warn-soft:rgba(251,191,36,0.14); --warn-border:rgba(251,191,36,0.38);
      --risk:#fb7185; --risk-soft:rgba(251,113,133,0.14); --risk-border:rgba(251,113,133,0.38);
      --guide:#a78bfa; --guide-soft:rgba(167,139,250,0.14); --guide-border:rgba(167,139,250,0.35);
      --purple:#a78bfa; --teal:#2dd4bf;
      --text-on-warn:#140d00; --telemetry-pill-bg:#0c111ad6; --grid-dot:#94a3b81f;
      --explainer-stage-bg:#070b12; --canvas-grid-line:rgba(56,189,248,0.08);
      --rounded-xs:5px; --rounded-sm:8px; --rounded-md:12px; --rounded-lg:16px; --rounded-shell:18px; --rounded-full:9999px;
      --canvas-padding:24px; --card-padding:16px;
      /* Legacy artifact aliases mapped to DESIGN.md tokens */
      --bg:var(--bg-app); --card:var(--bg-card); --panel:var(--bg-panel); --text:var(--text-primary); --muted:var(--text-secondary); --bad:var(--risk);
    }
    @media (prefers-color-scheme: light) {
      :root {
        /* DESIGN.md Field Desk Light tokens */
        --bg-app:#efeae0; --bg-surface:#f7f4ec; --bg-panel:#fbf9f4; --bg-card:#ffffff; --bg-card-hover:#f3efe6; --bg-elevated:#f1ece1;
        --border:rgba(30,41,59,0.12); --border-strong:rgba(30,41,59,0.24); --border-subtle:#e2dcd0;
        --text-primary:#17202e; --text-secondary:#4c5a6d; --text-muted:#768396;
        --text-on-accent:#06121e;
        --accent:#0284c7; --accent-soft:rgba(2,132,199,0.1); --accent-border:rgba(2,132,199,0.34);
        --fresh:#059669; --fresh-soft:rgba(5,150,105,0.1); --fresh-stroke:rgba(5,150,105,0.44);
        --stale:#b45309; --stale-soft:rgba(217,119,6,0.12); --stale-stroke:rgba(217,119,6,0.52);
        --ok:#059669; --ok-soft:rgba(5,150,105,0.1); --ok-border:rgba(5,150,105,0.34);
        --warn:#b45309; --warn-soft:rgba(217,119,6,0.12); --warn-border:rgba(217,119,6,0.36);
        --risk:#be123c; --risk-soft:rgba(225,29,72,0.1); --risk-border:rgba(225,29,72,0.34);
        --guide:#6d28d9; --guide-soft:rgba(109,40,217,0.1); --guide-border:rgba(109,40,217,0.3);
        --purple:#6d28d9; --teal:#0d9488;
        --text-on-warn:#ffffff; --telemetry-pill-bg:#0c111ad6; --grid-dot:rgba(30,41,59,0.12);
        --explainer-stage-bg:#f1ece1; --canvas-grid-line:rgba(2,132,199,0.08);
      }
    }
    * { box-sizing:border-box; }
    :focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition:none !important; animation:none !important; scroll-behavior:auto !important; } }
    .dnode:hover rect, .dnode:focus-visible rect { stroke-width:2.6; }
    .script-summary { cursor:pointer; color:var(--accent); font-weight:700; }
    body { margin:0; padding:24px; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif; line-height:1.55; }
    .wrap { max-width:1080px; margin:0 auto; }
    .hero { background:linear-gradient(145deg,var(--card),var(--panel)); border:1px solid var(--border); border-radius:14px; padding:20px; margin-bottom:16px; }
    .pills { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; font-size:12px; font-weight:700; }
    .pill { padding:3px 10px; border-radius:999px; border:1px solid var(--border); background:var(--bg); }
    .pill.bug { color:var(--bad); border-color:var(--risk-border); }
    .pill.impl { color:var(--accent); border-color:var(--accent-border); }
    .pill.ste { color:var(--ok); border-color:var(--ok-border); }
    h1 { margin:0 0 10px; font-size:20px; }
    .analogy { border-left:3px solid var(--warn); background:var(--bg); padding:10px 14px; border-radius:8px; color:var(--muted); }
    .box { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; margin-bottom:14px; }
    .grid2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:12px; margin-bottom:14px; }
    .card { background:var(--card); border:1px solid var(--border); border-left:4px solid var(--accent); border-radius:10px; padding:14px; }
    .card.cause { border-left-color:var(--bad); }
    .card.why { border-left-color:var(--purple); }
    .card.result { border-left-color:var(--ok); }
    .card.impact { border-left-color:var(--warn); }
    .card h3 { margin:0 0 8px; font-size:14px; }
    /* Story 7.3 — Stage 2 pop-out fallback shell (DESIGN.md stage2-popout tokens) */
    .stage2-popout { background:var(--bg-surface); border:1px solid var(--border-strong); border-radius:14px; padding:16px; margin-bottom:16px; }
    .stage2-header { display:flex; align-items:center; gap:8px; flex-wrap:wrap; background:var(--bg-card); border:1px solid var(--border); border-radius:10px; padding:10px 12px; margin-bottom:10px; }
    .stage2-title { margin:0; font-size:17px; flex:1 1 auto; }
    .pill.target-tag { background:var(--purple); color:var(--bg-app); border-color:var(--purple); }
    .missing-banner { display:flex; align-items:center; gap:10px; flex-wrap:wrap; background:var(--warn-soft); border:1px solid var(--warn-border); border-radius:10px; padding:9px 12px; margin-bottom:10px; color:var(--text-primary); font-size:13px; }
    .missing-banner .missing-text { flex:1 1 240px; }
    .missing-banner strong { color:var(--warn); }
    .install-cta { background:var(--warn); color:var(--text-on-warn); border:1px solid var(--warn-border); font-weight:700; }
    .install-offline-note { flex-basis:100%; font-size:12px; color:var(--text-secondary); }
    .stage2-stage { position:relative; background:var(--bg-elevated); background-image:radial-gradient(var(--grid-dot) 1px, transparent 1px); background-size:18px 18px; border:1px solid var(--border); border-radius:10px; padding:34px 12px 12px; min-height:270px; }
    .telemetry-pill { position:absolute; top:8px; right:10px; background:var(--telemetry-pill-bg); color:#e7edf6; border:1px solid var(--border-strong); border-radius:999px; padding:3px 10px; font-size:11px; font-weight:600; }
    .stage2-deep-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
    @media (max-width:740px) { .stage2-deep-grid { grid-template-columns:1fr; } }
    .stage2-deep-card { background:var(--bg-card); border:1px solid var(--border); border-radius:10px; padding:14px; font-size:13px; color:var(--text-secondary); overflow-wrap:anywhere; }
    .stage2-deep-card h3 { margin:0 0 8px; font-size:12px; text-transform:uppercase; letter-spacing:0.06em; color:var(--text-muted); }
    .stage2-deep-card.how { border-top:3px solid var(--accent); }
    .stage2-deep-card.trade { border-top:3px solid var(--warn); }
    .stage2-deep-card.code { border-top:3px solid var(--ok); }
    .chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
    .chip { font-size:11.5px; padding:4px 9px; border-radius:6px; border:1px solid var(--border); background:var(--bg); cursor:pointer; color:var(--text); max-width:100%; overflow-wrap:anywhere; text-align:left; }
    .chip.high { border-color:var(--bad); }
    .chip.medium { border-color:var(--warn); }
    .chip.selected { border-color:var(--accent); background:var(--accent-soft); }
    .inspector { margin-top:10px; padding:8px 12px; border-radius:8px; background:var(--bg); border:1px solid var(--border); font-size:12.5px; color:var(--muted); overflow-wrap:anywhere; }
    .inspector.has-selection { border-color:var(--accent-border); color:var(--text-primary); }
    .chk-row { display:flex; align-items:flex-start; gap:8px; padding:6px 0; border-bottom:1px solid var(--border); cursor:pointer; }
    .chk-row:last-child { border-bottom:none; }
    .chk-row input:checked + span { text-decoration:line-through; color:var(--text-muted); }
    .btn { border:1px solid var(--border); background:var(--panel); color:var(--text); border-radius:7px; padding:6px 12px; font-weight:700; cursor:pointer; }
    .btn:hover { border-color:var(--accent); }
    pre { background:var(--bg); border:1px solid var(--border); padding:12px; border-radius:8px; white-space:pre-wrap; font-size:12.5px; color:var(--muted); }
    svg { width:100%; height:auto; display:block; }
    /* Story 6.3 — X-Ray dual-coding contract (Plain STE-80 <-> Tech).
       The panel and this export share the markup; Story 6.6 adds the local
       toggle button that flips body[data-xray-mode]. */
    .xray-dual > .xray-plain { display:inline; }
    .xray-dual > .xray-tech { display:none; }
    body[data-xray-mode="tech"] .xray-dual > .xray-plain { display:none; }
    body[data-xray-mode="tech"] .xray-dual > .xray-tech { display:inline; }
    .sym { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:0.86em; font-weight:600; padding:1px 5px; border-radius:5px; background:var(--accent-soft); color:var(--accent); border:1px solid var(--accent-border); overflow-wrap:anywhere; }
    /* Story 6.6 — 10s Radar card, local X-Ray toggle & microBlocks parity.
       All colors resolve from the Dark HUD / Field Desk Light tokens above;
       no literal palette values live here (see theme-parity assertions). */
    .radar-card { display:flex; flex-direction:column; gap:8px; }
    .radar-top { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
    .radar-badges { display:flex; flex-wrap:wrap; gap:6px; }
    .pill.ok { color:var(--ok); border-color:var(--ok-border); }
    .pill.warn { color:var(--warn); border-color:var(--warn-border); }
    .pill.grammar { color:var(--accent); border-color:var(--accent-border); }
    .xray-toggle { appearance:none; display:inline-flex; align-items:center; gap:4px; padding:4px 9px; border-radius:999px; border:1px solid var(--border-strong); background:var(--bg-card); font-family:inherit; font-size:11px; font-weight:700; color:var(--text-secondary); cursor:pointer; white-space:nowrap; }
    .xray-toggle:hover { border-color:var(--accent-border); color:var(--text-primary); }
    .xray-toggle[data-mode="tech"] { background:var(--accent-soft); border-color:var(--accent-border); color:var(--accent); }
    .radar-meta-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .radar-time { font-size:11px; color:var(--text-muted); margin-left:auto; }
    .tldr-headline { font-size:15px; line-height:1.45; word-break:break-word; }
    .wait-strip { border-top:1px solid var(--border); padding-top:8px; display:flex; flex-direction:column; gap:6px; }
    .wait-badge { display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:700; color:var(--text-primary); }
    .wait-badge.none { color:var(--ok); }
    .wait-badge.blocked { color:var(--risk); }
    .wait-badge.choice, .wait-badge.action, .wait-badge.reply { color:var(--warn); }
    .wait-prompt { font-size:12.5px; color:var(--text-secondary); }
    .wait-chips { display:flex; flex-wrap:wrap; gap:6px; }
    .action-chip { appearance:none; display:inline-flex; align-items:center; gap:5px; padding:5px 9px; border-radius:7px; font-size:11.5px; font-weight:600; border:1px solid var(--border-strong); background:var(--bg-elevated); color:var(--text-primary); cursor:pointer; max-width:100%; text-align:left; word-break:break-word; }
    .action-chip:hover { border-color:var(--accent-border); background:var(--accent-soft); color:var(--accent); }
    .action-chip.primary { background:var(--accent-soft); border-color:var(--accent-border); color:var(--accent); }
    .action-chip.selected { background:var(--ok-soft); border-color:var(--ok-border); color:var(--ok); }
    .wait-offline-note { font-size:11.5px; color:var(--text-muted); font-style:italic; }
    .micro-block { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; margin-bottom:14px; }
    .block-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px; }
    .choice-grid { display:flex; flex-direction:column; gap:6px; }
    .choice-item { appearance:none; display:flex; align-items:flex-start; justify-content:space-between; gap:8px; padding:8px 9px; border-radius:8px; border:1px solid var(--border); background:var(--bg-elevated); text-align:left; cursor:pointer; color:var(--text-primary); word-break:break-word; }
    .choice-item:hover { border-color:var(--accent-border); background:var(--bg-card-hover); }
    .choice-item.picked { border-color:var(--ok-border); background:var(--ok-soft); }
    .choice-key { width:20px; height:20px; border-radius:5px; background:var(--bg-card); border:1px solid var(--border-strong); display:inline-flex; align-items:center; justify-content:center; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11px; font-weight:700; flex-shrink:0; margin-top:1px; }
    .choice-text { flex:1; min-width:0; font-size:12px; }
    .tradeoff-bars { display:flex; flex-wrap:wrap; gap:8px; margin-top:4px; }
    .tbar { font-size:10px; color:var(--text-muted); display:inline-flex; align-items:center; gap:4px; }
    .tbar-track { width:34px; height:4px; border-radius:99px; background:var(--border); overflow:hidden; display:inline-block; }
    .tbar-fill { height:100%; background:var(--accent); border-radius:99px; display:block; }
    .proof-pill-row { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; }
    .proof-pill { appearance:none; display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:7px; font-size:11px; font-weight:600; border:1px solid var(--border); background:var(--bg-elevated); color:var(--text-secondary); cursor:pointer; max-width:100%; text-align:left; word-break:break-word; }
    .proof-pill.ok { color:var(--ok); border-color:var(--ok-border); background:var(--ok-soft); }
    .proof-pill.risk { color:var(--risk); border-color:var(--risk-border); background:var(--risk-soft); }
    .proof-pill.info { color:var(--text-secondary); }
    .proof-detail { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11px; color:var(--text-secondary); background:var(--bg-elevated); border:1px solid var(--border); border-radius:6px; padding:6px 8px; display:none; white-space:pre-wrap; word-break:break-word; margin-bottom:6px; }
    .proof-detail.open { display:block; }
    .audit-row { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; padding:5px 8px; border-radius:6px; background:var(--bg-elevated); border:1px solid var(--border-subtle); margin-bottom:5px; font-size:11.6px; }
    .micro-block.unclear-box { background:var(--warn-soft); border-color:var(--warn-border); }
    .unclear-title { color:var(--warn); }
    .raw-quote { margin:0; padding:8px 10px; background:var(--bg-elevated); border:1px solid var(--border); border-radius:7px; font-size:11.5px; color:var(--text-primary); white-space:pre-wrap; overflow-wrap:anywhere; }
    .scene-pill-row { display:flex; gap:5px; flex-wrap:wrap; margin-bottom:9px; }
    .scene-pill { appearance:none; border:1px solid var(--border); background:var(--bg-panel); color:var(--text-secondary); border-radius:6px; padding:4px 8px; font-size:11px; font-weight:600; cursor:pointer; }
    .scene-pill.active { border-color:var(--accent); background:var(--accent-soft); color:var(--text-primary); }
    .muted { color:var(--muted); }
    /* Story 6.4 — kinetic dash-flow edges (animation disabled by the global
       prefers-reduced-motion rule above). */
    .dash-flow { stroke-dasharray:5 4; animation:flowDash 1.4s linear infinite; }
    @keyframes flowDash { to { stroke-dashoffset:-18; } }
    /* Story 17.2 — VibeCompass Wide-Stage Browser Brief (max-width 1080px, 62/38 split) */
    .vc-wide-shell { background:var(--bg-surface); border:1px solid var(--border-strong); border-radius:var(--rounded-shell); padding:var(--canvas-padding); margin-bottom:18px; }
    .vc-wide-header { display:flex; flex-wrap:wrap; align-items:flex-start; justify-content:space-between; gap:12px; padding-bottom:14px; border-bottom:1px solid var(--border); margin-bottom:16px; }
    .vc-wide-identity { flex:1 1 360px; min-width:0; }
    .vc-wide-badges { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; align-items:center; }
    .vc-snapshot-badge, .vc-anchor-pill, .vc-freshness-pill { font-size:11px; font-weight:600; padding:3px 9px; border-radius:var(--rounded-full); border:1px solid var(--border); background:var(--bg-elevated); color:var(--text-secondary); }
    .vc-snapshot-badge { border-color:var(--accent-border); background:var(--accent-soft); color:var(--accent); }
    .vc-freshness-pill.is-live { border-color:var(--fresh-stroke); background:var(--fresh-soft); color:var(--fresh); }
    .vc-freshness-pill.is-stale { border-color:var(--stale-stroke); background:var(--stale-soft); color:var(--stale); border-style:dashed; }
    .vc-freshness-pill.is-degraded { border-color:var(--risk-border); background:var(--risk-soft); color:var(--risk); border-style:dashed; }
    .vc-wide-title { margin:0 0 4px; font-size:18px; font-weight:700; line-height:1.3; color:var(--text-primary); }
    .vc-wide-summary { margin:0; font-size:13px; color:var(--text-secondary); }
    .vc-zoom-dial { display:inline-flex; flex-wrap:wrap; gap:4px; padding:4px; border-radius:var(--rounded-full); border:1px solid var(--border); background:var(--bg-elevated); }
    .vc-zoom-notch { appearance:none; border:1px solid transparent; background:transparent; color:var(--text-secondary); border-radius:var(--rounded-full); padding:6px 12px; font-family:inherit; font-size:12px; font-weight:600; cursor:pointer; }
    .vc-zoom-notch[aria-checked="true"] { background:var(--bg-card); border-color:var(--accent-border); color:var(--text-primary); }
    .vc-wide-grid { display:grid; grid-template-columns:minmax(0,1fr); gap:16px; align-items:start; }
    @media (min-width:960px) { .vc-wide-grid { grid-template-columns:minmax(0,62fr) minmax(0,38fr); } }
    .vc-wide-primary, .vc-wide-aside { min-width:0; display:flex; flex-direction:column; gap:14px; }
    .vc-notch-panel { background:var(--bg-panel); border:1px solid var(--border); border-radius:var(--rounded-md); padding:var(--card-padding); }
    .vc-section-heading { margin:0 0 8px; font-size:13.5px; font-weight:600; color:var(--text-primary); }
    .vc-plain-headline { margin:0 0 10px; font-size:14px; font-weight:600; color:var(--text-primary); }
    .vc-bullets { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
    .vc-bullet-item { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:8px 10px; border-radius:var(--rounded-sm); border:1px solid var(--border); background:var(--bg-card); font-size:12.5px; }
    .vc-bullet-label { font-size:11px; font-weight:700; padding:2px 7px; border-radius:var(--rounded-xs); background:var(--accent-soft); border:1px solid var(--accent-border); color:var(--accent); }
    .vc-bullet-text { flex:1 1 200px; color:var(--text-primary); overflow-wrap:anywhere; }
    .vc-file-link { appearance:none; display:inline-flex; align-items:center; padding:3px 8px; border-radius:var(--rounded-xs); border:1px solid var(--border-strong); background:var(--bg-card); color:var(--text-primary); font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11px; font-weight:600; cursor:pointer; max-width:100%; overflow-wrap:anywhere; text-align:left; }
    .vc-file-link:hover { background:var(--accent-soft); border-color:var(--accent-border); color:var(--accent); }
    .vc-flow-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
    .vc-flow-meta { font-size:11.5px; color:var(--text-secondary); }
    .vc-flow-canvas { background:var(--bg-elevated); background-image:radial-gradient(var(--grid-dot) 1px, transparent 1px); background-size:18px 18px; border:1px solid var(--border); border-radius:var(--rounded-md); padding:8px; }
    .vc-flow-canvas.is-live { border-color:var(--fresh-stroke); }
    .vc-flow-canvas.is-stale { border-color:var(--stale-stroke); border-style:dashed; }
    .vc-flow-canvas.is-degraded { border-color:var(--risk-border); border-style:dashed; }
    .vc-flow-canvas-svg { width:100%; height:auto; display:block; }
    .vc-flow-node, .vc-flow-edge { cursor:pointer; }
    .vc-flow-node:focus-visible, .vc-flow-edge:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
    .vc-flow-hint { margin:8px 0 0; font-size:12px; color:var(--text-secondary); }
    .vc-code-proof { display:flex; flex-direction:column; gap:12px; }
    .vc-code-file { background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--rounded-md); padding:10px; }
    .vc-code-file.is-focused-snippet { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent-border); }
    .vc-code-file-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px; }
    .vc-code-file-name { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11.5px; color:var(--text-secondary); }
    .vc-code-meta { font-size:11px; color:var(--text-secondary); font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    .vc-code-note { margin:0; font-size:12px; color:var(--text-secondary); }
    .vc-code-hunk { margin-top:6px; border:1px solid var(--border-subtle); border-radius:var(--rounded-sm); overflow:hidden; }
    .vc-code-hunk-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:5px 8px; background:var(--bg-card); border-bottom:1px solid var(--border); }
    .vc-code-context { font-size:11px; color:var(--text-secondary); font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    .vc-code-lines { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11.5px; line-height:1.48; overflow-x:auto; }
    .vc-code-line { display:grid; grid-template-columns:38px 16px minmax(0,1fr); gap:4px; padding:1px 8px; white-space:pre-wrap; word-break:break-word; }
    .vc-code-line.is-added { background:var(--fresh-soft); }
    .vc-code-line.is-removed { background:var(--risk-soft); }
    .vc-code-num { color:var(--text-muted); text-align:right; user-select:none; }
    .vc-code-sign { color:var(--text-secondary); user-select:none; }
    .vc-code-text { color:var(--text-primary); }
    .vc-detail-card, .vc-feedback-card { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--rounded-md); padding:var(--card-padding); }
    .vc-detail-body { margin:0 0 8px; font-size:12.5px; color:var(--text-secondary); overflow-wrap:anywhere; }
    .vc-detail-anchors { display:flex; flex-wrap:wrap; gap:6px; }
    .vc-feedback-label { display:block; font-size:12px; color:var(--text-secondary); margin-bottom:6px; }
    .vc-note-input { width:100%; background:var(--bg-elevated); color:var(--text-primary); border:1px solid var(--border-strong); border-radius:var(--rounded-sm); padding:8px 10px; font-family:inherit; font-size:12.5px; resize:vertical; }
    .vc-feedback-actions { margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; }
    .vc-prompt-preview { margin:8px 0 0; padding:8px 10px; background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--rounded-sm); font-size:11.5px; color:var(--text-primary); white-space:pre-wrap; overflow-wrap:anywhere; }
    .vc-zcode-boundary { margin-top:10px; padding:8px 10px; border-radius:var(--rounded-sm); border:1px solid var(--border); background:var(--bg-elevated); font-size:11.5px; color:var(--text-secondary); }
    .vc-study-guide-section { margin-top:16px; padding-top:14px; border-top:1px solid var(--border); }
    .vc-study-head { display:flex; align-items:baseline; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px; }
    .vc-study-sub { font-size:12px; color:var(--text-secondary); }
    .vc-study-guide-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:12px; }
    .vc-concept-card { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--rounded-md); padding:var(--card-padding); display:flex; flex-direction:column; gap:8px; }
    .vc-concept-card.is-muted { padding:10px 14px; background:var(--bg-elevated); }
    .vc-concept-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
    .vc-concept-title-group { display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0; }
    .vc-concept-pill { font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:var(--rounded-full); background:var(--guide-soft); border:1px solid var(--guide-border); color:var(--guide); }
    .vc-concept-title { margin:0; font-size:13.5px; font-weight:700; color:var(--text-primary); }
    .vc-mute-btn { appearance:none; border:1px solid var(--border-strong); background:var(--bg-elevated); color:var(--text-secondary); border-radius:var(--rounded-xs); padding:4px 8px; font-size:11px; font-weight:600; cursor:pointer; }
    .vc-mute-btn:hover { border-color:var(--accent-border); color:var(--text-primary); }
    .vc-concept-summary { margin:0 0 6px; font-size:12.5px; color:var(--text-primary); }
    .vc-concept-repo { margin:0 0 8px; font-size:12px; color:var(--text-secondary); }
    .vc-concept-anchors { display:flex; flex-wrap:wrap; gap:6px; }
    .vc-empty-note { margin:0; font-size:12.5px; color:var(--text-secondary); }
    .vc-offline-toast { margin-top:12px; padding:8px 12px; border-radius:var(--rounded-sm); border:1px solid var(--fresh-stroke); background:var(--fresh-soft); color:var(--text-primary); font-size:12px; font-weight:600; }
    /* Story 6.6 — Field Desk Light semantic wash overrides placed after base
       rules so cascade applies >= 13.3:1 ink over soft fills in light mode. */
    @media (prefers-color-scheme: light) {
      .pill.impl { color:var(--text-primary); background:var(--accent-soft); }
      .pill.bug { color:var(--text-primary); background:var(--risk-soft); }
      .pill.ste { color:var(--text-primary); background:var(--ok-soft); }
      .pill.ok { color:var(--text-primary); background:var(--ok-soft); }
      .pill.warn { color:var(--text-primary); background:var(--warn-soft); }
      .script-summary,
      .sym,
      .action-chip.primary,
      .action-chip.selected,
      .action-chip:hover,
      .proof-pill.ok,
      .proof-pill.risk,
      .choice-item.picked,
      .xray-toggle[data-mode="tech"],
      .scene-pill.active,
      .wait-badge,
      .wait-badge.none,
      .wait-badge.blocked,
      .wait-badge.choice,
      .wait-badge.action,
      .wait-badge.reply,
      .pill.grammar,
      .missing-banner strong,
      .unclear-title,
      .vc-snapshot-badge,
      .vc-freshness-pill,
      .vc-bullet-label,
      .vc-file-link:hover,
      .vc-concept-pill,
      .vc-offline-toast { color:var(--text-primary); }
    }
  </style>
</head>
<body data-xray-mode="plain">
<div class="wrap">
${vcWideBriefMarkup}
  <div class="hero radar-card" role="region" aria-label="10 second radar summary">
    <div class="radar-top">
      <div class="radar-badges">
        <span class="pill ${verdictCls}" id="radarVerdictPill">${escapeHtml(verdict)}</span>
        <span class="pill ${verifyCls}" id="radarVerifyCount">${escapeHtml(verifyText)}</span>
      </div>
      <button class="xray-toggle" id="btnXrayToggle" type="button" data-mode="plain" aria-pressed="false" aria-label="Toggle X-Ray Plain and Technical view" title="Swap Plain and Technical labels locally (no network)">⚡ X-Ray</button>
    </div>
    <h1 class="tldr-headline" id="tldrHeadline">${dual(
      d.xray?.plain?.headline || d.tldrHeadline,
      d.xray?.tech?.headline || d.tldrHeadline,
      14
    )}</h1>
    <div class="radar-meta-row">
      <span class="pill ${isBug ? "bug" : "impl"}" id="activeModePill">${isBug ? "🐛 BUG FIX" : "🚀 IMPLEMENTATION"}</span>
      <span class="pill">VibeCompass</span>
      <span class="pill ste">📖 ~${metrics.estimatedReadSeconds}s · ${escapeHtml(metrics.grade === "STE-80" ? "Clear" : metrics.grade)} (${metrics.score}%)</span>
      <span class="pill ${d.complexity?.level === "complex" ? "warn" : ""}">${d.complexity?.level === "complex" ? "🧩 Complex Workflow" : "⚡ Focused Turn"}</span>
      <span class="radar-time">${escapeHtml(timestamp)}</span>
    </div>
    ${String(d.realWorldAnalogy || "").trim() ? `<div class="analogy"><strong>💡 Picture It Like This:</strong> ${escapeHtml(d.realWorldAnalogy)}</div>` : ""}
    <div class="wait-strip" id="radarWaitingStrip">
      <span class="wait-badge ${waitingState}">${EXPORT_WAITING_ICONS[waitingState]} ${escapeHtml(waiting.label || "All Clear")}</span>
      <div class="wait-prompt" id="waitingPromptText">${dual(waiting.prompt || "All changes verified. Ready for next task.", waiting.prompt || "All changes verified. Ready for next task.")}</div>
      <div class="wait-chips" id="waitingChipsRow">${waitingChipsMarkup}</div>
      <div class="wait-offline-note" id="waitOfflineNote" hidden>Offline export — send replies from the live panel.</div>
    </div>
  </div>
${stage2Markup}
${unclearMarkup}
  ${
    choicesMarkup
      ? `<div class="micro-block" id="microBlockChoices">
    <div class="block-head"><strong>🗳️ Waiting On You — Pick a Path</strong><span class="pill" id="choicePickedPill" hidden>Selected</span></div>
    <div class="choice-grid" id="choiceGrid">
    ${choicesMarkup}
    </div>
  </div>`
      : ""
  }

  <div class="box micro-block" id="microBlockDiagram">
    <div class="block-head">
      <strong>🗺️ ${dual(diagram.title || "Architecture & Flow Diagram", diagram.techTitle || diagram.title || "Architecture & Flow Diagram")}</strong>
      <span class="pill grammar">${escapeHtml(grammarLabel)}</span>
    </div>
    <svg id="diagramSvg" viewBox="0 0 460 190" data-grammar="${escapeHtml(grammar)}" role="group" aria-label="${escapeHtml(grammarLabel)} diagram — click or press Enter on a node to inspect it"></svg>
    <div class="chips" id="fileChips"></div>
    <div class="inspector" id="nodeInspector" role="status" aria-live="polite" aria-atomic="true">Click or press Enter on a diagram node or file chip to inspect its role and risk level.</div>
  </div>

  <div class="grid2">
    ${cardData
      .map(
        (c) => `<div class="card ${c.cls}"><h3>${escapeHtml(c.k)}</h3><div>${escapeHtml(c.v)}</div></div>`
      )
      .join("\n    ")}
  </div>

  <div class="grid2">
    <div class="box micro-block" id="microBlockProofAudit">
      <h3 style="margin:0 0 8px;">🔍 Ground-Truth Proof & Watch Out</h3>
      <div class="proof-pill-row" id="proofPillRow">
      ${proofPillsMarkup}
      </div>
      <div id="proofDetailList">
      ${proofDetailsMarkup}
      </div>
      <hr style="border:none;border-top:1px solid var(--border);margin:10px 0;">
      ${auditRowsMarkup}
    </div>
    <div class="box">
      <h3 style="margin:0 0 8px;">☑️ Human Verification Checklist</h3>
      ${(d.verificationChecklist || [])
        .map(
          (c) => `<label class="chk-row"><input type="checkbox" ${c.checked ? "checked" : ""} /><span><strong>${escapeHtml(c.text)}</strong> <span style="color:var(--muted);font-size:12px;">(${escapeHtml(c.source)})</span></span></label>`
        )
        .join("")}
    </div>
  </div>

  ${lessonsMarkup}

  ${
    scenes.length > 0
      ? `<div class="box micro-block" id="explainerStageWrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <strong>🎬 ${d.complexity?.level === "complex" ? "Complex-Workflow" : "Anytime"} Animated Explainer</strong>
      <div style="display:flex;gap:6px;">
        <button class="btn" id="btnPlayScene" aria-pressed="false" aria-label="Play animated explainer">▶ Play</button>
        <button class="btn" id="btnPauseScene" aria-pressed="true" aria-label="Pause animated explainer">⏸ Pause</button>
      </div>
    </div>
    <div class="scene-pill-row" id="explainerScenePills" role="group" aria-label="Explainer scenes">${scenePillsMarkup}</div>
    <canvas id="sceneCanvas" width="880" height="230" style="width:100%;background:var(--explainer-stage-bg);border-radius:10px;border:1px solid var(--border);"></canvas>
    <div id="sceneCaption" style="margin-top:8px;font-weight:600;"></div>
    <details style="margin-top:10px;"><summary class="script-summary">📄 Plain-Text Narration Script (Verify Claims)</summary><pre>${escapeHtml(scriptText)}</pre></details>
  </div>`
      : ""
  }
</div>
<script>
(function(){
  var DATA = ${payloadJson};
  var SVG_W = 460;
  var svg = document.getElementById("diagramSvg");
  var inspector = document.getElementById("nodeInspector");
  var chipsEl = document.getElementById("fileChips");
  var nodes = DATA.diagram.nodes || [];
  var edges = DATA.diagram.edges || [];
  var groups = DATA.diagram.groups || [];
  var grammar = String(DATA.diagram.grammar || "subway-map");
  function esc(v){
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function resolveTokens(){
    var cs = null;
    try { cs = getComputedStyle(document.documentElement); } catch (e) {}
    function v(name){
      if (!cs || typeof cs.getPropertyValue !== "function") return "";
      return String(cs.getPropertyValue(name) || "").trim();
    }
    return {
      bgApp: v("--bg-app"), bgSurface: v("--bg-surface"), bgCard: v("--bg-card"), bgPanel: v("--bg-panel"), bgElevated: v("--bg-elevated"),
      border: v("--border"), borderStrong: v("--border-strong"), borderSubtle: v("--border-subtle"),
      textPrimary: v("--text-primary"), textSecondary: v("--text-secondary"), textMuted: v("--text-muted"), textOnAccent: v("--text-on-accent"),
      accent: v("--accent"), accentSoft: v("--accent-soft"), accentBorder: v("--accent-border"),
      fresh: v("--fresh") || v("--ok"), freshSoft: v("--fresh-soft") || v("--ok-soft"), freshStroke: v("--fresh-stroke") || v("--ok-border"),
      stale: v("--stale") || v("--warn"), staleSoft: v("--stale-soft") || v("--warn-soft"), staleStroke: v("--stale-stroke") || v("--warn-border"),
      ok: v("--ok"), okSoft: v("--ok-soft"), okBorder: v("--ok-border"),
      warn: v("--warn"), warnSoft: v("--warn-soft"), warnBorder: v("--warn-border"),
      risk: v("--risk"), riskSoft: v("--risk-soft"), riskBorder: v("--risk-border"),
      guide: v("--guide") || v("--purple"), guideSoft: v("--guide-soft"), guideBorder: v("--guide-border"),
      gridDot: v("--grid-dot") || v("--border"),
      explainerStageBg: v("--explainer-stage-bg"), canvasGridLine: v("--canvas-grid-line")
    };
  }
  var selectedNodeId = null;
  var selectedFilePath = null;
  var defaultInspectorText = "Click or press Enter on a diagram node or file chip to inspect its role and risk level.";

  // ---- Story 6.4 / 6.6 — 5-grammar inline SVG builder (panel parity, ES5).
  // All colors resolve from CSS tokens so Dark HUD and Field Desk Light (via
  // prefers-color-scheme) restyle the export without a re-embed. Raw node and
  // edge text is escaped before interpolation (C8). ----
  function nodeRiskColor(n, T){
    if (n.risk === "high") return T.risk;
    if (n.risk === "medium") return T.warn;
    if (n.status === "active") return T.accent;
    return T.ok;
  }
  function edgeColor(e, T, fallback){
    if (e.risk === "high") return T.risk;
    if (e.risk === "medium") return T.warn;
    return fallback || T.accent;
  }
  function arrowMarkerId(e, T, fallback){
    if (e.risk === "high") return "vd-arrow-risk";
    if (e.risk === "medium") return "vd-arrow-warn";
    if (fallback === T.ok) return "vd-arrow-ok";
    return "vd-arrow";
  }
  function defsMarkup(T){
    function marker(id, fill){
      return '<marker id="' + id + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="' + esc(fill) + '" /></marker>';
    }
    return '<defs>' + marker("vd-arrow", T.accent) + marker("vd-arrow-risk", T.risk) + marker("vd-arrow-warn", T.warn) + marker("vd-arrow-ok", T.ok) + '</defs>';
  }
  function stepBadge(mx, my, stepNumber, color, T){
    return '<circle cx="' + mx + '" cy="' + my + '" r="8.5" fill="' + esc(T.bgApp) + '" stroke="' + esc(color) + '" stroke-width="1.5" />' +
      '<text x="' + mx + '" y="' + (my + 3.5) + '" text-anchor="middle" fill="' + esc(T.textPrimary) + '" font-size="9.5" font-weight="800">' + esc(stepNumber) + '</text>';
  }
  function nodeBox(n, p, T, isSelected, opts){
    opts = opts || {};
    var maxTitle = opts.maxTitleChars || 20;
    var maxSub = opts.maxSubChars || 24;
    var titleSize = opts.titleSize || "11";
    var riskColor = nodeRiskColor(n, T);
    var fill = isSelected ? T.accentSoft : T.bgCard;
    var strokeW = isSelected ? "2.4" : "1.5";
    var textX = p.x + (opts.accentLeftBar ? 12 : 9);
    var shortPlain = String(n.label || "").slice(0, maxTitle);
    var shortTech = String(n.techLabel || n.label || "").slice(0, maxTitle);
    var shortSub = String(n.sublabel || n.role || "").slice(0, maxSub);
    var nAria = (n.label || "Node") + " — " + (n.role || "Step") + ", risk " + String(n.risk || "low").toUpperCase() + (n.file ? ", file " + n.file : "");
    var titleMarkup = (n.techLabel && n.techLabel !== n.label)
      ? '<text class="xray-dual" x="' + textX + '" y="' + (p.y + 19) + '" fill="' + esc(T.textPrimary) + '" font-size="' + titleSize + '" font-weight="800"><tspan class="xray-plain">' + esc(shortPlain) + '</tspan><tspan class="xray-tech">' + esc(shortTech) + '</tspan></text>'
      : '<text x="' + textX + '" y="' + (p.y + 19) + '" fill="' + esc(T.textPrimary) + '" font-size="' + titleSize + '" font-weight="800">' + esc(shortPlain) + '</text>';
    var leftBarMarkup = opts.accentLeftBar
      ? '<rect x="' + (p.x + 2.5) + '" y="' + (p.y + 6) + '" width="3.5" height="' + Math.max(12, p.h - 12) + '" rx="2" fill="' + esc(riskColor) + '" />'
      : "";
    var stationDotMarkup = opts.stationDot
      ? '<circle cx="' + (p.x + p.w - 11) + '" cy="' + (p.y + 11) + '" r="3.8" fill="' + esc(T.bgApp) + '" stroke="' + esc(riskColor) + '" stroke-width="1.8" />'
      : "";
    return '<g class="dnode" tabindex="0" role="button" aria-pressed="' + (isSelected ? "true" : "false") + '" aria-label="' + esc(nAria) + '" data-id="' + esc(n.id) + '" style="cursor:pointer">' +
      '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="8" fill="' + esc(fill) + '" stroke="' + esc(riskColor) + '" stroke-width="' + strokeW + '" />' +
      leftBarMarkup + stationDotMarkup + titleMarkup +
      '<text x="' + textX + '" y="' + (p.y + 34) + '" fill="' + esc(T.textSecondary) + '" font-size="9.5">' + esc(shortSub) + '</text>' +
      '<text x="' + textX + '" y="' + (p.y + 48) + '" fill="' + esc(riskColor) + '" font-size="8.6" font-weight="700">' + esc(String(n.risk || "low").toUpperCase()) + ' · ' + esc(n.role || "") + '</text>' +
      '</g>';
  }
  function buildGrammarMarkup(T){
    // 1. SEQUENCE: actor headers along the top, dashed lifelines, step arrows.
    if (grammar === "sequence") {
      var count = nodes.length;
      var padX = 10;
      var gapX = count >= 5 ? 8 : 14;
      var seqBoxW = Math.floor((SVG_W - padX * 2 - gapX * (count - 1)) / count);
      var boxH = 54;
      var headerY = 12;
      var edgeStepY = 30;
      var seqSvgH = Math.max(122, headerY + boxH + 26 + Math.max(1, edges.length) * edgeStepY + 10);
      var lifelineEndY = seqSvgH - 10;
      var pos = {};
      var maxTitle = count >= 5 ? 10 : count === 4 ? 13 : 18;
      var maxSub = count >= 5 ? 11 : count === 4 ? 15 : 22;
      var lifelinesMarkup = "";
      var nodesMarkup = "";
      nodes.forEach(function(n, i){
        var x = padX + i * (seqBoxW + gapX);
        var cx = Math.round(x + seqBoxW / 2);
        pos[n.id] = { x: x, y: headerY, w: seqBoxW, h: boxH, cx: cx };
        lifelinesMarkup += '<line x1="' + cx + '" y1="' + (headerY + boxH) + '" x2="' + cx + '" y2="' + lifelineEndY + '" stroke="' + esc(T.borderStrong) + '" stroke-width="1.3" stroke-dasharray="3 3" />';
        nodesMarkup += nodeBox(n, pos[n.id], T, selectedNodeId === n.id, { maxTitleChars: maxTitle, maxSubChars: maxSub, titleSize: count >= 5 ? "9.8" : "10.8" });
      });
      var edgesMarkup = "";
      edges.forEach(function(e, idx){
        var a = pos[e.from], b = pos[e.to];
        if (!a || !b) return;
        var ey = headerY + boxH + 24 + idx * edgeStepY;
        var color = edgeColor(e, T);
        var marker = arrowMarkerId(e, T);
        var stepNum = e.stepNumber || idx + 1;
        if (a.cx === b.cx) {
          var lx = a.cx;
          edgesMarkup += '<path d="M ' + lx + ' ' + (ey - 8) + ' C ' + (lx + 26) + ' ' + (ey - 8) + ', ' + (lx + 26) + ' ' + (ey + 8) + ', ' + (lx + 4) + ' ' + (ey + 8) + '" fill="none" class="dash-flow" stroke="' + esc(color) + '" stroke-width="1.8" marker-end="url(#' + marker + ')" />';
          edgesMarkup += stepBadge(lx + 18, ey, stepNum, color, T);
        } else {
          var dir = b.cx > a.cx ? 1 : -1;
          var x1 = a.cx + dir * 4;
          var x2 = b.cx - dir * 6;
          var mx = Math.round((x1 + x2) / 2);
          edgesMarkup += '<line x1="' + x1 + '" y1="' + ey + '" x2="' + x2 + '" y2="' + ey + '" class="dash-flow" stroke="' + esc(color) + '" stroke-width="1.8" marker-end="url(#' + marker + ')" />';
          if (e.label) {
            edgesMarkup += '<text x="' + mx + '" y="' + (ey - 11) + '" text-anchor="middle" fill="' + esc(T.textSecondary) + '" font-size="8.6">' + esc(String(e.label).slice(0, 18)) + '</text>';
          }
          edgesMarkup += stepBadge(mx, ey, stepNum, color, T);
        }
      });
      return { svgH: seqSvgH, markup: defsMarkup(T) + lifelinesMarkup + edgesMarkup + nodesMarkup };
    }

    // 2. BEFORE-AFTER: two-lane split with the AD-14 lane-safe edge guard.
    if (grammar === "before-after") {
      var hasExplicitLanes = nodes.some(function(n){ return n.lane === "before" || n.lane === "after"; });
      var beforeNodes = hasExplicitLanes
        ? nodes.filter(function(n){ return n.lane === "before"; })
        : nodes.slice(0, Math.ceil(nodes.length / 2));
      var afterNodes = hasExplicitLanes
        ? nodes.filter(function(n){ return n.lane !== "before"; })
        : nodes.slice(Math.ceil(nodes.length / 2));
      var beforeGroup = (Array.isArray(groups) ? groups : []).find(function(g){ return g.lane === "before"; });
      var afterGroup = (Array.isArray(groups) ? groups : []).find(function(g){ return g.lane === "after"; });
      var beforeTitle = (beforeGroup && beforeGroup.label) || "BEFORE";
      var afterTitle = (afterGroup && afterGroup.label) || "AFTER";
      var laneW = 214;
      var leftX = 8;
      var rightX = 238;
      var nodeW = 194;
      var nodeH = 54;
      var startY = 34;
      var gapY = 24;
      var maxRows = Math.max(1, beforeNodes.length, afterNodes.length);
      var laneH = 34 + maxRows * nodeH + Math.max(0, maxRows - 1) * gapY + 12;
      var baSvgH = laneH + 16;
      var lanesMarkup = '<rect x="' + leftX + '" y="8" width="' + laneW + '" height="' + laneH + '" rx="10" fill="' + esc(T.riskSoft) + '" stroke="' + esc(T.riskBorder) + '" stroke-width="1.2" />' +
        '<text x="' + (leftX + 12) + '" y="24" fill="' + esc(T.risk) + '" font-size="9.5" font-weight="800">' + esc(String(beforeTitle).toUpperCase()) + '</text>' +
        '<rect x="' + rightX + '" y="8" width="' + laneW + '" height="' + laneH + '" rx="10" fill="' + esc(T.okSoft) + '" stroke="' + esc(T.okBorder) + '" stroke-width="1.2" />' +
        '<text x="' + (rightX + 12) + '" y="24" fill="' + esc(T.ok) + '" font-size="9.5" font-weight="800">' + esc(String(afterTitle).toUpperCase()) + '</text>';
      var pos = {};
      var laneOf = {};
      var nodesMarkup = "";
      beforeNodes.forEach(function(n, idx){
        var p = { x: leftX + 10, y: startY + idx * (nodeH + gapY), w: nodeW, h: nodeH };
        pos[n.id] = p;
        laneOf[n.id] = "before";
        nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: 23, maxSubChars: 26 });
      });
      afterNodes.forEach(function(n, idx){
        var p = { x: rightX + 10, y: startY + idx * (nodeH + gapY), w: nodeW, h: nodeH };
        pos[n.id] = p;
        laneOf[n.id] = "after";
        nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: 23, maxSubChars: 26 });
      });
      var edgesMarkup = "";
      edges.forEach(function(e, idx){
        var a = pos[e.from], b = pos[e.to];
        if (!a || !b) return;
        if (laneOf[e.from] !== laneOf[e.to]) return;
        var x1 = Math.round(a.x + a.w / 2);
        var y1 = a.y + a.h;
        var x2 = Math.round(b.x + b.w / 2);
        var y2 = b.y - 4;
        var mx = Math.round((x1 + x2) / 2);
        var my = Math.round((y1 + y2) / 2);
        var laneFallback = laneOf[e.from] === "after" ? T.ok : T.risk;
        var color = edgeColor(e, T, laneFallback);
        var marker = arrowMarkerId(e, T, laneFallback);
        edgesMarkup += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="dash-flow" stroke="' + esc(color) + '" stroke-width="1.8" marker-end="url(#' + marker + ')" />';
        edgesMarkup += stepBadge(mx, my, e.stepNumber || idx + 1, color, T);
      });
      return { svgH: baSvgH, markup: defsMarkup(T) + lanesMarkup + edgesMarkup + nodesMarkup };
    }

    // 3. DECISION-TREE: root decision node -> branched choice leaves.
    if (grammar === "decision-tree") {
      var rootNode = nodes.find(function(n){ return n.branch === "root"; }) || nodes[0];
      var branchNodes = nodes.filter(function(n){ return n.id !== rootNode.id; });
      var pos = {};
      var nodesMarkup = "";
      if (branchNodes.length === 0) {
        var soloPos = { x: 130, y: 16, w: 200, h: 56 };
        pos[rootNode.id] = soloPos;
        nodesMarkup += nodeBox(rootNode, soloPos, T, selectedNodeId === rootNode.id, { maxTitleChars: 24, maxSubChars: 28 });
        return { svgH: 92, markup: defsMarkup(T) + nodesMarkup };
      }
      var rootPos = { x: 135, y: 12, w: 190, h: 54 };
      pos[rootNode.id] = rootPos;
      nodesMarkup += nodeBox(rootNode, rootPos, T, selectedNodeId === rootNode.id, { maxTitleChars: 22, maxSubChars: 25 });
      var bCols = branchNodes.length <= 3 ? branchNodes.length : 3;
      var bPadX = 12;
      var bGapX = 14;
      var bW = Math.floor((SVG_W - bPadX * 2 - bGapX * (bCols - 1)) / bCols);
      var bH = 56;
      var branchStartY = 102;
      var rowGap = 28;
      branchNodes.forEach(function(n, idx){
        var row = Math.floor(idx / bCols);
        var col = idx % bCols;
        var p = { x: bPadX + col * (bW + bGapX), y: branchStartY + row * (bH + rowGap), w: bW, h: bH };
        pos[n.id] = p;
        nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: bCols === 3 ? 16 : 21, maxSubChars: bCols === 3 ? 18 : 24 });
      });
      var bRows = Math.ceil(branchNodes.length / bCols);
      var dtSvgH = branchStartY + bRows * bH + Math.max(0, bRows - 1) * rowGap + 14;
      var edgesMarkup = "";
      edges.forEach(function(e, idx){
        var a = pos[e.from], b = pos[e.to];
        if (!a || !b) return;
        var sx = Math.round(a.x + a.w / 2);
        var sy = a.y + a.h;
        var tx = Math.round(b.x + b.w / 2);
        var ty = b.y - 4;
        var midY = Math.round((sy + ty) / 2);
        var mx = Math.round((sx + tx) / 2);
        var color = edgeColor(e, T);
        var marker = arrowMarkerId(e, T);
        edgesMarkup += '<path d="M ' + sx + ' ' + sy + ' C ' + sx + ' ' + midY + ', ' + tx + ' ' + midY + ', ' + tx + ' ' + ty + '" fill="none" class="dash-flow" stroke="' + esc(color) + '" stroke-width="1.8" marker-end="url(#' + marker + ')" />';
        edgesMarkup += stepBadge(mx, midY, e.stepNumber || idx + 1, color, T);
      });
      return { svgH: dtSvgH, markup: defsMarkup(T) + edgesMarkup + nodesMarkup };
    }

    // 4. SUBWAY-MAP: grouped layer tracks or subway-line station nodes.
    if (grammar === "subway-map") {
      var laneNames = [];
      nodes.forEach(function(n){
        var lane = String(n.lane || "").trim();
        if (lane && laneNames.indexOf(lane) === -1) laneNames.push(lane);
      });
      var useLaneTracks = laneNames.length >= 2 || (Array.isArray(groups) && groups.length >= 2);
      var pos = {};
      var trackMarkup = "";
      var nodesMarkup = "";
      var smSvgH = 160;
      if (useLaneTracks) {
        var orderedLanes = [];
        (Array.isArray(groups) ? groups : []).forEach(function(g){
          var laneId = String((g && (g.lane || g.id)) || "").trim();
          if (laneId && orderedLanes.indexOf(laneId) === -1) orderedLanes.push(laneId);
        });
        laneNames.forEach(function(laneId){
          if (orderedLanes.indexOf(laneId) === -1) orderedLanes.push(laneId);
        });
        var laneBuckets = orderedLanes
          .map(function(laneId){
            var label = laneId;
            (Array.isArray(groups) ? groups : []).forEach(function(g){
              if (g && (g.lane === laneId || g.id === laneId) && g.label) label = g.label;
            });
            return {
              id: laneId,
              label: label,
              items: nodes.filter(function(n){ return (n.lane || orderedLanes[0]) === laneId; })
            };
          })
          .filter(function(b){ return b.items.length > 0; });
        var unplaced = nodes.filter(function(n){ return !pos[n.id] && !laneBuckets.some(function(b){ return b.items.indexOf(n) !== -1; }); });
        if (unplaced.length > 0 && laneBuckets.length > 0) {
          unplaced.forEach(function(n){ laneBuckets[laneBuckets.length - 1].items.push(n); });
        }
        var lanePad = 10;
        var laneGap = 14;
        var laneBoxH = 78;
        var cursorY = 10;
        laneBuckets.forEach(function(bucket){
          var count = bucket.items.length;
          var innerPad = 12;
          var gapX = 18;
          var boxW = Math.min(200, Math.floor((SVG_W - lanePad * 2 - innerPad * 2 - gapX * (count - 1)) / count));
          var boxH = 54;
          var railY = cursorY + 26;
          trackMarkup += '<rect x="' + lanePad + '" y="' + cursorY + '" width="' + (SVG_W - lanePad * 2) + '" height="' + laneBoxH + '" rx="9" fill="' + esc(T.bgCard) + '" fill-opacity="0.35" stroke="' + esc(T.border) + '" stroke-width="1" />';
          trackMarkup += '<text x="' + (lanePad + 10) + '" y="' + (cursorY + 13) + '" fill="' + esc(T.textMuted) + '" font-size="9" font-weight="800">' + esc(String(bucket.label).toUpperCase()) + '</text>';
          trackMarkup += '<line x1="' + (lanePad + 12) + '" y1="' + (railY + 20) + '" x2="' + (SVG_W - lanePad - 12) + '" y2="' + (railY + 20) + '" stroke="' + esc(T.borderStrong) + '" stroke-width="2.5" />';
          bucket.items.forEach(function(n, idx){
            var p = { x: lanePad + innerPad + idx * (boxW + gapX), y: cursorY + 18, w: boxW, h: boxH };
            pos[n.id] = p;
            nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: count >= 3 ? 16 : 22, maxSubChars: count >= 3 ? 18 : 26, stationDot: true });
          });
          cursorY += laneBoxH + laneGap;
        });
        smSvgH = cursorY;
      } else {
        var cols = nodes.length <= 2 ? nodes.length : nodes.length <= 4 ? 2 : 3;
        var rows = Math.ceil(nodes.length / cols);
        var padX = 14;
        var padY = 16;
        var gapX = 26;
        var gapY = 30;
        var boxW = Math.floor((SVG_W - padX * 2 - gapX * (cols - 1)) / cols);
        var boxH = 58;
        smSvgH = padY * 2 + rows * boxH + Math.max(0, rows - 1) * gapY;
        for (var r = 0; r < rows; r++) {
          var railY = padY + r * (boxH + gapY) + Math.round(boxH / 2);
          trackMarkup += '<line x1="' + padX + '" y1="' + railY + '" x2="' + (SVG_W - padX) + '" y2="' + railY + '" stroke="' + esc(T.borderStrong) + '" stroke-width="2.4" />';
        }
        nodes.forEach(function(n, i){
          var row = Math.floor(i / cols);
          var colInRow = i % cols;
          var col = row % 2 === 1 ? cols - 1 - colInRow : colInRow;
          var p = { x: padX + col * (boxW + gapX), y: padY + row * (boxH + gapY), w: boxW, h: boxH };
          pos[n.id] = p;
          nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: cols === 3 ? 16 : 22, maxSubChars: cols === 3 ? 18 : 26, stationDot: true });
        });
      }
      var edgesMarkup = "";
      edges.forEach(function(e, idx){
        var a = pos[e.from], b = pos[e.to];
        if (!a || !b) return;
        var ax = a.x + a.w / 2, ay = a.y + a.h / 2;
        var bx = b.x + b.w / 2, by = b.y + b.h / 2;
        var x1 = ax, y1 = ay, x2 = bx, y2 = by;
        if (Math.abs(ay - by) < 10) {
          x1 = bx > ax ? a.x + a.w : a.x;
          x2 = bx > ax ? b.x - 4 : b.x + b.w + 4;
        } else {
          y1 = by > ay ? a.y + a.h : a.y;
          y2 = by > ay ? b.y - 4 : b.y + b.h + 4;
        }
        var mx = Math.round((x1 + x2) / 2);
        var my = Math.round((y1 + y2) / 2);
        var color = edgeColor(e, T);
        var marker = arrowMarkerId(e, T);
        edgesMarkup += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="dash-flow" stroke="' + esc(color) + '" stroke-width="2" marker-end="url(#' + marker + ')" />';
        edgesMarkup += stepBadge(mx, my, e.stepNumber || idx + 1, color, T);
      });
      return { svgH: smSvgH, markup: defsMarkup(T) + trackMarkup + edgesMarkup + nodesMarkup };
    }

    // 5. FLOW-DIFF (default): directional left-accented diff cards.
    var cols = nodes.length <= 2 ? nodes.length : nodes.length <= 4 ? 2 : 3;
    var rows = Math.ceil(nodes.length / cols);
    var padX = 14;
    var padY = 16;
    var gapX = 26;
    var gapY = 30;
    var boxW = Math.floor((SVG_W - padX * 2 - gapX * (cols - 1)) / cols);
    var boxH = 58;
    var fdSvgH = padY * 2 + rows * boxH + Math.max(0, rows - 1) * gapY;
    var pos = {};
    var nodesMarkup = "";
    nodes.forEach(function(n, i){
      var row = Math.floor(i / cols);
      var colInRow = i % cols;
      var col = row % 2 === 1 ? cols - 1 - colInRow : colInRow;
      var p = { x: padX + col * (boxW + gapX), y: padY + row * (boxH + gapY), w: boxW, h: boxH };
      pos[n.id] = p;
      nodesMarkup += nodeBox(n, p, T, selectedNodeId === n.id, { maxTitleChars: cols === 3 ? 15 : 21, maxSubChars: cols === 3 ? 17 : 25, accentLeftBar: true });
    });
    var edgesMarkup = "";
    edges.forEach(function(e, idx){
      var a = pos[e.from], b = pos[e.to];
      if (!a || !b) return;
      var ax = a.x + a.w / 2, ay = a.y + a.h / 2;
      var bx = b.x + b.w / 2, by = b.y + b.h / 2;
      var x1 = ax, y1 = ay, x2 = bx, y2 = by;
      if (Math.abs(ay - by) < 10) {
        x1 = bx > ax ? a.x + a.w : a.x;
        x2 = bx > ax ? b.x - 4 : b.x + b.w + 4;
      } else {
        y1 = by > ay ? a.y + a.h : a.y;
        y2 = by > ay ? b.y - 4 : b.y + b.h + 4;
      }
      var mx = Math.round((x1 + x2) / 2);
      var my = Math.round((y1 + y2) / 2);
      var color = edgeColor(e, T);
      var marker = arrowMarkerId(e, T);
      edgesMarkup += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="dash-flow" stroke="' + esc(color) + '" stroke-width="1.8" marker-end="url(#' + marker + ')" />';
      edgesMarkup += stepBadge(mx, my, e.stepNumber || idx + 1, color, T);
    });
    return { svgH: fdSvgH, markup: defsMarkup(T) + edgesMarkup + nodesMarkup };
  }
  function syncInspector(text, active){
    inspector.textContent = text;
    if (inspector.classList && inspector.classList.toggle) {
      inspector.classList.toggle("has-selection", Boolean(active));
    }
  }
  function renderChips(){
    chipsEl.innerHTML = "";
    (DATA.touchedFiles || []).forEach(function(f, fidx){
      var btn = document.createElement("button");
      var matched = nodes.find(function(x){ return x.file === f.path || x.label === f.shortName; });
      var isSel = Boolean((matched && selectedNodeId === matched.id) || (!matched && selectedFilePath === f.path));
      btn.className = "chip " + (f.risk || "low") + (isSel ? " selected" : "");
      btn.setAttribute("data-fidx", String(fidx));
      btn.setAttribute("aria-pressed", isSel ? "true" : "false");
      btn.textContent = (f.icon || "📄") + " " + f.shortName + " · " + (f.risk || "low").toUpperCase();
      btn.addEventListener("click", function(){
        if (matched) {
          inspectNode(matched, { toggle: true, focusChipIdx: fidx });
        } else {
          selectedNodeId = null;
          if (selectedFilePath === f.path) {
            selectedFilePath = null;
            syncInspector(defaultInspectorText, false);
          } else {
            selectedFilePath = f.path;
            syncInspector(f.path + " — " + f.role + " (" + (f.intent || f.risk) + ")", true);
          }
          renderDiagram();
          renderChips();
          if (chipsEl.querySelectorAll) {
            var targetChip = Array.prototype.find.call(chipsEl.querySelectorAll(".chip"), function(el){ return el.getAttribute("data-fidx") === String(fidx); });
            if (targetChip && typeof targetChip.focus === "function") targetChip.focus();
          }
        }
      });
      chipsEl.appendChild(btn);
    });
  }
  function inspectNode(n, opts){
    var toggle = opts && opts.toggle;
    var focusNode = opts && opts.focusNode;
    var focusChipIdx = opts && opts.focusChipIdx;
    selectedFilePath = null;
    if (toggle && selectedNodeId === n.id) {
      selectedNodeId = null;
      syncInspector(defaultInspectorText, false);
    } else {
      selectedNodeId = n.id;
      syncInspector((n.label || "") + " — Role: " + (n.role || "Step") + " · Risk: " + (n.risk || "low").toUpperCase() + (n.file ? " · File: " + n.file : ""), true);
    }
    renderDiagram();
    renderChips();
    if (focusNode) {
      var target = Array.prototype.find.call(svg.querySelectorAll(".dnode"), function(el){ return el.getAttribute("data-id") === n.id; });
      if (target && typeof target.focus === "function") target.focus();
    } else if (focusChipIdx !== undefined && focusChipIdx !== null && chipsEl.querySelectorAll) {
      var chipTarget = Array.prototype.find.call(chipsEl.querySelectorAll(".chip"), function(el){ return el.getAttribute("data-fidx") === String(focusChipIdx); });
      if (chipTarget && typeof chipTarget.focus === "function") chipTarget.focus();
    }
  }
  function renderDiagram(){
    var T = resolveTokens();
    if (!nodes.length) {
      svg.innerHTML = '<text x="230" y="105" text-anchor="middle" fill="'+T.textSecondary+'" font-size="13">Diagram pending…</text>';
      return;
    }
    var built = buildGrammarMarkup(T);
    if (svg.setAttribute) svg.setAttribute("viewBox", "0 0 " + SVG_W + " " + built.svgH);
    svg.innerHTML = built.markup;
    svg.querySelectorAll(".dnode").forEach(function(g){
      function activate(fromKb){
        var id = g.getAttribute("data-id");
        var found = nodes.find(function(x){ return x.id === id; });
        if(found) inspectNode(found, { toggle: true, focusNode: fromKb });
      }
      g.addEventListener("click", function(){ activate(false); });
      g.addEventListener("keydown", function(e){
        if(e.key === "Enter" || e.key === " "){ e.preventDefault(); activate(true); }
      });
    });
  }
  renderDiagram();
  renderChips();
  var scenes = DATA.scenes || [];
  var canvas = document.getElementById("sceneCanvas");
  var drawFrame = null;
  function reducedMotion(){
    try { return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }
  if(canvas && scenes.length){
    var ctx = canvas.getContext("2d"), idx = 0, playing = false, t = 0, raf = null;
    var cap = document.getElementById("sceneCaption");
    drawFrame = function(){
      var T = resolveTokens();
      var rm = reducedMotion();
      ctx.clearRect(0,0,880,230);
      ctx.fillStyle = T.explainerStageBg; ctx.fillRect(0,0,880,230);
      ctx.strokeStyle = T.canvasGridLine;
      for(var gx=0;gx<880;gx+=40){ ctx.beginPath(); ctx.moveTo(gx,0); ctx.lineTo(gx,230); ctx.stroke(); }
      for(var gy=0;gy<230;gy+=40){ ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(880,gy); ctx.stroke(); }
      var sc = scenes[idx] || scenes[0];
      var hi = new Set(sc.highlightNodeIds || []);
      nodes.forEach(function(n, i){
        var nx = 60 + i * (760 / Math.max(1, nodes.length)), ny = 75, nw = 150, nh = 70;
        var active = hi.has(n.id);
        ctx.fillStyle = active ? T.accentSoft : T.bgCard;
        ctx.strokeStyle = active ? T.accent : T.borderStrong;
        ctx.lineWidth = active ? 3 : 1.5;
        ctx.beginPath(); ctx.roundRect(nx, ny, nw, nh, 10); ctx.fill(); ctx.stroke();
        ctx.fillStyle = T.textPrimary; ctx.font = "bold 13px sans-serif";
        ctx.fillText((n.label||"").slice(0,18), nx+12, ny+28);
        ctx.fillStyle = T.textSecondary; ctx.font = "11px sans-serif";
        ctx.fillText((n.sublabel||"").slice(0,22), nx+12, ny+48);
        if(i < nodes.length - 1 && playing && !rm){
          var pulseX = nx + nw + ((t % 60)/60) * ((760 / Math.max(1, nodes.length)) - nw);
          ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(pulseX, ny + nh/2, 4, 0, Math.PI*2); ctx.fill();
        }
      });
      ctx.fillStyle = T.warn; ctx.font = "bold 14px sans-serif";
      ctx.fillText(sc.title || "", 28, 34);
      cap.textContent = sc.narration || "";
    };
    var pillsEl = document.getElementById("explainerScenePills");
    function syncScenePills(){
      var pills = pillsEl && pillsEl.querySelectorAll ? pillsEl.querySelectorAll(".scene-pill") : [];
      for (var si = 0; si < pills.length; si++) {
        var isOn = Number(pills[si].getAttribute("data-scene-idx")) === idx;
        pills[si].className = "scene-pill" + (isOn ? " active" : "");
        pills[si].setAttribute("aria-pressed", isOn ? "true" : "false");
        pills[si].setAttribute("tabindex", isOn ? "0" : "-1");
      }
    }
    function tick(){
      t++;
      if(playing && t % 240 === 0){
        idx = (idx + 1) % scenes.length;
        syncScenePills();
      }
      drawFrame();
      if(playing && !reducedMotion()) raf = requestAnimationFrame(tick);
    }
    drawFrame();
    var btnPlay = document.getElementById("btnPlayScene");
    var btnPause = document.getElementById("btnPauseScene");
    function syncPlaybackButtons(){
      if (btnPlay) btnPlay.setAttribute("aria-pressed", playing ? "true" : "false");
      if (btnPause) btnPause.setAttribute("aria-pressed", playing ? "false" : "true");
    }
    if (btnPlay) {
      btnPlay.addEventListener("click", function(){
        if(!playing){
          playing = true;
          syncPlaybackButtons();
          if(reducedMotion()){ drawFrame(); } else { tick(); }
        }
      });
    }
    if (btnPause) {
      btnPause.addEventListener("click", function(){
        playing = false;
        syncPlaybackButtons();
        if(raf) cancelAnimationFrame(raf);
      });
    }
    // Story 6.5/6.6 — Canvas tour scene pills: click & Arrow/Home/End keyboard
    // navigation (panel parity).
    if (pillsEl && pillsEl.querySelectorAll) {
      var pills = pillsEl.querySelectorAll(".scene-pill");
      for (var pi = 0; pi < pills.length; pi++) {
        (function(pill){
          pill.addEventListener("click", function(){
            idx = Number(pill.getAttribute("data-scene-idx")) || 0;
            t = 0;
            syncScenePills();
            drawFrame();
          });
        })(pills[pi]);
      }
      if (pillsEl.addEventListener) {
        pillsEl.addEventListener("keydown", function(e){
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
          var list = pillsEl.querySelectorAll(".scene-pill");
          if (!list || !list.length) return;
          var cur = idx;
          if (e.key === "ArrowRight") idx = (cur + 1) % list.length;
          else if (e.key === "ArrowLeft") idx = (cur - 1 + list.length) % list.length;
          else if (e.key === "Home") idx = 0;
          else if (e.key === "End") idx = list.length - 1;
          if (e.preventDefault) e.preventDefault();
          t = 0;
          syncScenePills();
          drawFrame();
          if (list[idx] && typeof list[idx].focus === "function") list[idx].focus();
        });
      }
      syncScenePills();
    }
  }
  // ---- Story 6.6 — local X-Ray toggle (Plain STE-80 <-> Tech).
  // One body[data-xray-mode] attribute write swaps every pre-bound
  // .xray-plain/.xray-tech pair with CSS only: zero RPC, zero network.
  var xrayRoot = (typeof document !== "undefined" && document.body) || document.documentElement;
  var xrayBtn = document.getElementById("btnXrayToggle");
  function currentXrayMode(){
    var mode = xrayRoot && xrayRoot.getAttribute ? xrayRoot.getAttribute("data-xray-mode") : null;
    return String(mode || "plain") === "tech" ? "tech" : "plain";
  }
  function syncXrayButton(){
    if (!xrayBtn) return;
    var mode = currentXrayMode();
    xrayBtn.setAttribute("data-mode", mode);
    xrayBtn.setAttribute("aria-pressed", mode === "tech" ? "true" : "false");
    xrayBtn.textContent = mode === "tech" ? "⚡ X-Ray · Tech" : "⚡ X-Ray · Plain";
  }
  function toggleXrayMode(){
    if (xrayRoot && xrayRoot.setAttribute) {
      xrayRoot.setAttribute("data-xray-mode", currentXrayMode() === "tech" ? "plain" : "tech");
      syncXrayButton();
    }
  }
  if (xrayBtn) {
    xrayBtn.addEventListener("click", toggleXrayMode);
  }
  syncXrayButton();

  // ---- Story 6.2 offline microBlocks: local selection state only. ----
  function queryButtons(containerId, selector){
    var container = document.getElementById(containerId);
    if (!container || !container.querySelectorAll || typeof container.querySelectorAll !== "function") return [];
    return container.querySelectorAll(selector);
  }
  // Waiting chips: select locally + surface the prompt to send from the live
  // panel (offline artifacts cannot dispatch ui/message).
  var waitNote = document.getElementById("waitOfflineNote");
  var waitingPayload = (DATA.waiting && Array.isArray(DATA.waiting.chips)) ? DATA.waiting.chips : [];
  queryButtons("waitingChipsRow", ".action-chip").forEach(function(btn){
    btn.addEventListener("click", function(){
      var chipId = btn.getAttribute("data-chip-id");
      var prompt = "";
      waitingPayload.forEach(function(c){
        if (c && c.id === chipId) prompt = String(c.messagePrompt || c.label || "");
      });
      var all = queryButtons("waitingChipsRow", ".action-chip");
      for (var i = 0; i < all.length; i++) {
        var picked = all[i].getAttribute("data-chip-id") === chipId;
        all[i].className = "action-chip" + (picked ? " selected" : "");
        all[i].setAttribute("aria-pressed", picked ? "true" : "false");
      }
      if (waitNote) {
        waitNote.textContent = prompt
          ? "Offline export — send this reply from the live panel: " + prompt
          : "Offline export — send replies from the live panel.";
        if (waitNote.removeAttribute) waitNote.removeAttribute("hidden");
      }
    });
  });
  // Choice grid: mark the picked option locally (offline; no chat dispatch).
  queryButtons("choiceGrid", ".choice-item").forEach(function(btn){
    btn.addEventListener("click", function(){
      var all = queryButtons("choiceGrid", ".choice-item");
      var pickedKey = null;
      for (var i = 0; i < all.length; i++) {
        var picked = all[i] === btn;
        if (picked) pickedKey = all[i].getAttribute("data-choice-key");
        all[i].className = "choice-item" + (picked ? " picked" : "");
        all[i].setAttribute("aria-pressed", picked ? "true" : "false");
      }
      var pickedPill = document.getElementById("choicePickedPill");
      if (pickedPill) {
        pickedPill.textContent = "Selected: " + (pickedKey || "?");
        if (pickedPill.removeAttribute) pickedPill.removeAttribute("hidden");
      }
    });
  });
  // Proof pills: expand/collapse the matching proof-detail locally.
  queryButtons("proofPillRow", ".proof-pill").forEach(function(btn){
    btn.addEventListener("click", function(){
      var idxAttr = btn.getAttribute("data-proof-idx");
      var detail = document.getElementById("proofDetail-" + idxAttr);
      var open = detail && detail.classList && detail.classList.contains && detail.classList.contains("open");
      if (detail && detail.classList && detail.classList.toggle) detail.classList.toggle("open", !open);
      btn.setAttribute("aria-expanded", open ? "false" : "true");
    });
  });
  // Story 7.3 — offline Install CTA: reveal the local install note (zero RPC).
  var installBtn = document.getElementById("btnInstallPluginExport");
  if (installBtn) installBtn.addEventListener("click", function(){
    var note = document.getElementById("installOfflineNote");
    if (note && note.removeAttribute) note.removeAttribute("hidden");
  });

  // ---- Story 17.2 — VibeCompass Wide-Stage Browser Brief offline controller ----
  var vcCi = (DATA && DATA.changeInspector) ? DATA.changeInspector : {};
  var vcNotchesData = vcCi.notches || {};
  var vcFlowData = vcNotchesData.concreteFlow || {};
  var vcFlowNodes = Array.isArray(vcFlowData.nodes) ? vcFlowData.nodes.slice(0, 16) : [];
  var vcFlowEdges = Array.isArray(vcFlowData.edges) ? vcFlowData.edges : [];
  var vcInitVs = (DATA && DATA.viewState) ? DATA.viewState : {};
  var vcInitSel = (vcInitVs && vcInitVs.selection) ? vcInitVs.selection : {};
  var vcValidNotches = ["plain-why", "concrete-flow", "exact-code"];
  var vcState = {
    notchId: vcValidNotches.indexOf(vcInitVs.notchId) !== -1 ? vcInitVs.notchId : "plain-why",
    filePath: vcInitSel.filePath || null,
    nodeId: vcInitSel.nodeId || null,
    activeEdgeId: vcInitVs.activeEdgeId || null,
    mutedIds: Array.isArray(DATA && DATA.mutedStudyConcepts) ? DATA.mutedStudyConcepts.slice() : []
  };
  var vcToastTimer = null;

  function vcShowToast(msg){
    var toastEl = document.getElementById("vcOfflineToast");
    if (!toastEl) return;
    toastEl.textContent = String(msg || "");
    if (toastEl.removeAttribute) toastEl.removeAttribute("hidden");
    if (toastEl.style) toastEl.style.display = "block";
    if (vcToastTimer) clearTimeout(vcToastTimer);
    vcToastTimer = setTimeout(function(){
      if (toastEl.setAttribute) toastEl.setAttribute("hidden", "");
      if (toastEl.style) toastEl.style.display = "none";
    }, 4000);
  }

  function vcCopyText(text, onDone){
    var clip = typeof navigator !== "undefined" && navigator && navigator.clipboard ? navigator.clipboard : null;
    if (clip && typeof clip.writeText === "function") {
      try {
        var res = clip.writeText(text);
        if (res && typeof res.then === "function") {
          res.then(function(){ onDone(true); }, function(){ onDone(false); });
          return;
        }
        onDone(true);
        return;
      } catch (e) {}
    }
    onDone(false);
  }

  function vcSafeId(raw){
    return String(raw || "item").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "item";
  }

  function vcSetNotch(nextNotchId, shouldFocus){
    if (vcValidNotches.indexOf(nextNotchId) === -1) nextNotchId = "plain-why";
    vcState.notchId = nextNotchId;
    var dial = document.getElementById("vcZoomDial");
    var radios = dial && dial.querySelectorAll ? dial.querySelectorAll(".vc-zoom-notch") : [];
    for (var i = 0; i < radios.length; i++) {
      var r = radios[i];
      var isOn = r.getAttribute("data-notch") === nextNotchId;
      r.setAttribute("aria-checked", isOn ? "true" : "false");
      r.setAttribute("tabindex", isOn ? "0" : "-1");
      if (shouldFocus && isOn && typeof r.focus === "function") r.focus();
    }
    var panelMap = [
      { id: "vcNotchPanelPlainWhy", notch: "plain-why" },
      { id: "vcNotchPanelConcreteFlow", notch: "concrete-flow" },
      { id: "vcNotchPanelExactCode", notch: "exact-code" }
    ];
    for (var j = 0; j < panelMap.length; j++) {
      var pEl = document.getElementById(panelMap[j].id);
      if (!pEl) continue;
      var active = panelMap[j].notch === nextNotchId;
      if (active) {
        if (pEl.removeAttribute) pEl.removeAttribute("hidden");
        if (pEl.style) pEl.style.display = "block";
      } else {
        if (pEl.setAttribute) pEl.setAttribute("hidden", "");
        if (pEl.style) pEl.style.display = "none";
      }
    }
  }

  function vcBindFileLink(btn){
    if (!btn || btn._vcBound) return;
    btn._vcBound = true;
    function activate(){
      var ref = btn.getAttribute("data-file-ref") || "";
      var fp = btn.getAttribute("data-file-path") || "";
      if (!ref) return;
      vcHandleFileLinkActivate(ref, fp);
    }
    btn.addEventListener("click", activate);
    btn.addEventListener("keydown", function(e){
      if (e.key === "Enter" || e.key === " ") {
        if (e.preventDefault) e.preventDefault();
        activate();
      }
    });
  }

  function vcHandleFileLinkActivate(fileRef, filePath){
    vcState.filePath = filePath || vcState.filePath;
    var codePane = document.getElementById("vcCodeProofPane");
    var matchedSnippet = null;
    if (codePane && codePane.querySelectorAll && filePath) {
      var files = codePane.querySelectorAll(".vc-code-file");
      for (var i = 0; i < files.length; i++) {
        if (files[i].classList) files[i].classList.remove("is-focused-snippet");
        if (files[i].getAttribute("data-file-path") === filePath && !matchedSnippet) {
          matchedSnippet = files[i];
        }
      }
    }
    if (matchedSnippet) {
      vcSetNotch("exact-code", false);
      if (matchedSnippet.classList) matchedSnippet.classList.add("is-focused-snippet");
      if (typeof matchedSnippet.scrollIntoView === "function") {
        matchedSnippet.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
    vcCopyText(fileRef, function(copied){
      if (matchedSnippet) {
        vcShowToast(copied ? "Copied " + fileRef + " and scrolled to snippet" : "Jumped to " + fileRef);
      } else {
        vcShowToast(copied ? "Copied " + fileRef : "Reference: " + fileRef + " (copy unavailable)");
      }
    });
  }

  function vcUpdateDetailCard(summaryText, anchorRef, anchorFilePath){
    var bodyEl = document.getElementById("vcNodeDetailBody");
    var anchorsEl = document.getElementById("vcNodeDetailAnchors");
    if (bodyEl) {
      bodyEl.textContent = summaryText || "Select a flow box, arrow, or file link to inspect its role and jump to its code snippet.";
    }
    if (anchorsEl) {
      anchorsEl.innerHTML = "";
      if (anchorRef) {
        var btn = document.createElement("button");
        btn.setAttribute("type", "button");
        btn.className = "vc-file-link";
        btn.setAttribute("data-file-ref", anchorRef);
        btn.setAttribute("data-file-path", anchorFilePath || "");
        btn.textContent = anchorRef;
        vcBindFileLink(btn);
        anchorsEl.appendChild(btn);
      }
    }
  }

  function vcRenderFlowCanvas(){
    var svgEl = document.getElementById("vcFlowCanvasSvg");
    if (!svgEl) return;
    var T = resolveTokens();
    var W = 760;
    if (!vcFlowNodes.length) {
      if (svgEl.setAttribute) svgEl.setAttribute("viewBox", "0 0 760 140");
      svgEl.innerHTML = '<text x="380" y="74" text-anchor="middle" fill="' + esc(T.textSecondary) + '" font-size="13">No flow nodes captured for this snapshot.</text>';
      return;
    }
    var cols = vcFlowNodes.length <= 2 ? vcFlowNodes.length : 3;
    var padX = 28;
    var padY = 24;
    var colGap = 30;
    var rowGap = 48;
    var nodeW = cols === 3 ? 214 : 260;
    var nodeH = 54;
    var rows = Math.ceil(vcFlowNodes.length / cols);
    var H = padY * 2 + rows * nodeH + Math.max(0, rows - 1) * rowGap;
    if (svgEl.setAttribute) svgEl.setAttribute("viewBox", "0 0 " + W + " " + H);

    var pos = {};
    var nodesMarkup = "";
    for (var i = 0; i < vcFlowNodes.length; i++) {
      var n = vcFlowNodes[i];
      var col = i % cols;
      var row = Math.floor(i / cols);
      var x = padX + col * (nodeW + colGap);
      var y = padY + row * (nodeH + rowGap);
      var cx = x + nodeW / 2;
      var cy = y + nodeH / 2;
      pos[n.id] = { x: x, y: y, w: nodeW, h: nodeH, cx: cx, cy: cy, node: n };
      var isSel = vcState.nodeId === n.id;
      var strokeColor = isSel ? T.accent : (n.risk === "high" ? T.risk : T.borderStrong);
      var fillColor = isSel ? T.accentSoft : T.bgCard;
      var titleText = String(n.label || n.filePath || n.id).slice(0, 24);
      var subText = String(n.sublabel || n.role || "").slice(0, 28);
      nodesMarkup += '<g class="vc-flow-node" id="vcFlowNode_' + esc(vcSafeId(n.id)) + '" tabindex="0" role="button" aria-pressed="' + (isSel ? "true" : "false") + '" aria-label="' + esc(titleText) + '" data-node-id="' + esc(n.id) + '">' +
        '<rect x="' + x + '" y="' + y + '" width="' + nodeW + '" height="' + nodeH + '" rx="8" fill="' + esc(fillColor) + '" stroke="' + esc(strokeColor) + '" stroke-width="' + (isSel ? "2.4" : "1.5") + '" />' +
        '<text x="' + (x + 12) + '" y="' + (y + 23) + '" fill="' + esc(T.textPrimary) + '" font-size="11.5" font-weight="700">' + esc(titleText) + '</text>' +
        (subText ? '<text x="' + (x + 12) + '" y="' + (y + 40) + '" fill="' + esc(T.textSecondary) + '" font-size="10">' + esc(subText) + '</text>' : "") +
        '</g>';
    }

    var edgesMarkup = "";
    for (var ei = 0; ei < vcFlowEdges.length; ei++) {
      var e = vcFlowEdges[ei];
      var a = pos[e.from];
      var b = pos[e.to];
      if (!a || !b) continue;
      var edgeId = String(e.id || ("e" + (ei + 1)));
      var isEdgeSel = vcState.activeEdgeId === edgeId;
      var mx = Math.round((a.cx + b.cx) / 2);
      var my = Math.round((a.cy + b.cy) / 2);
      var stepNum = e.stepNumber || (ei + 1);
      var edgeStroke = isEdgeSel ? T.accent : T.borderStrong;
      edgesMarkup += '<g class="vc-flow-edge" id="vcFlowEdge_' + esc(vcSafeId(edgeId)) + '" tabindex="0" role="button" aria-pressed="' + (isEdgeSel ? "true" : "false") + '" aria-label="' + esc("Step " + stepNum + ": " + (e.verb || "connects")) + '" data-edge-id="' + esc(edgeId) + '">' +
        '<line x1="' + a.cx + '" y1="' + a.cy + '" x2="' + b.cx + '" y2="' + b.cy + '" stroke="' + esc(edgeStroke) + '" stroke-width="' + (isEdgeSel ? "2.4" : "1.6") + '" marker-end="url(#vcFlowArrow)" />' +
        '<circle cx="' + mx + '" cy="' + my + '" r="9" fill="' + esc(isEdgeSel ? T.accent : T.bgCard) + '" stroke="' + esc(T.accent) + '" stroke-width="1.5" />' +
        '<text x="' + mx + '" y="' + (my + 3.5) + '" text-anchor="middle" fill="' + esc(isEdgeSel ? T.textOnAccent : T.textPrimary) + '" font-size="9.5" font-weight="700">' + esc(stepNum) + '</text>' +
        '</g>';
    }

    var defs = '<defs><marker id="vcFlowArrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="' + esc(T.accent) + '" /></marker></defs>';
    svgEl.innerHTML = defs + edgesMarkup + nodesMarkup;

    var nodeEls = svgEl.querySelectorAll ? svgEl.querySelectorAll(".vc-flow-node") : [];
    for (var ni = 0; ni < nodeEls.length; ni++) {
      (function(gEl){
        function onNode(fromKb){
          var nid = gEl.getAttribute("data-node-id");
          var found = vcFlowNodes.find(function(x){ return x.id === nid; });
          if (!found) return;
          vcState.activeEdgeId = null;
          if (vcState.nodeId === found.id) {
            vcState.nodeId = null;
            vcState.filePath = null;
            vcUpdateDetailCard(null, null, null);
          } else {
            vcState.nodeId = found.id;
            vcState.filePath = found.filePath || null;
            var aRef = (found.anchor && found.anchor.ref) || (found.filePath ? found.filePath + ":1" : "");
            var detail = (found.label || found.id) + " — " + (found.role || "Component") + " (risk: " + String(found.risk || "low").toUpperCase() + ")";
            vcUpdateDetailCard(detail, aRef, found.filePath || "");
          }
          vcRenderFlowCanvas();
          if (fromKb) {
            var refocused = document.getElementById("vcFlowNode_" + vcSafeId(found.id));
            if (refocused && typeof refocused.focus === "function") refocused.focus();
          }
        }
        gEl.addEventListener("click", function(){ onNode(false); });
        gEl.addEventListener("keydown", function(ev){
          if (ev.key === "Enter" || ev.key === " ") {
            if (ev.preventDefault) ev.preventDefault();
            onNode(true);
          }
        });
      })(nodeEls[ni]);
    }

    var edgeEls = svgEl.querySelectorAll ? svgEl.querySelectorAll(".vc-flow-edge") : [];
    for (var eIdx = 0; eIdx < edgeEls.length; eIdx++) {
      (function(gEl){
        function onEdge(fromKb){
          var eid = gEl.getAttribute("data-edge-id");
          var found = vcFlowEdges.find(function(x, i){ return String(x.id || ("e" + (i + 1))) === eid; });
          if (!found) return;
          vcState.nodeId = null;
          if (vcState.activeEdgeId === eid) {
            vcState.activeEdgeId = null;
            vcUpdateDetailCard(null, null, null);
          } else {
            vcState.activeEdgeId = eid;
            var srcN = pos[found.from] ? pos[found.from].node : null;
            var dstN = pos[found.to] ? pos[found.to].node : null;
            var aRef = (found.anchor && found.anchor.ref) || (srcN && srcN.filePath ? srcN.filePath + ":1" : "");
            var aFp = (found.anchor && found.anchor.filePath) || (srcN && srcN.filePath) || "";
            var detail = "Step " + (found.stepNumber || 1) + ": " + ((srcN && srcN.label) || found.from) + " " + (found.verb || "connects") + " " + ((dstN && dstN.label) || found.to);
            vcUpdateDetailCard(detail, aRef, aFp);
          }
          vcRenderFlowCanvas();
          if (fromKb) {
            var refocused = document.getElementById("vcFlowEdge_" + vcSafeId(eid));
            if (refocused && typeof refocused.focus === "function") refocused.focus();
          }
        }
        gEl.addEventListener("click", function(){ onEdge(false); });
        gEl.addEventListener("keydown", function(ev){
          if (ev.key === "Enter" || ev.key === " ") {
            if (ev.preventDefault) ev.preventDefault();
            onEdge(true);
          }
        });
      })(edgeEls[eIdx]);
    }
  }

  var vcDial = document.getElementById("vcZoomDial");
  if (vcDial && vcDial.querySelectorAll) {
    var dialBtns = vcDial.querySelectorAll(".vc-zoom-notch");
    for (var di = 0; di < dialBtns.length; di++) {
      (function(btn){
        btn.addEventListener("click", function(){
          vcSetNotch(btn.getAttribute("data-notch"), true);
        });
      })(dialBtns[di]);
    }
    vcDial.addEventListener("keydown", function(e){
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
      if (e.preventDefault) e.preventDefault();
      var curIdx = vcValidNotches.indexOf(vcState.notchId);
      if (curIdx === -1) curIdx = 0;
      var nextIdx = curIdx;
      if (e.key === "ArrowRight") nextIdx = (curIdx + 1) % vcValidNotches.length;
      else if (e.key === "ArrowLeft") nextIdx = (curIdx - 1 + vcValidNotches.length) % vcValidNotches.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = vcValidNotches.length - 1;
      vcSetNotch(vcValidNotches[nextIdx], true);
    });
  }

  var vcWideRoot = document.getElementById("vcWideBrief");
  if (vcWideRoot && vcWideRoot.querySelectorAll) {
    var staticLinks = vcWideRoot.querySelectorAll(".vc-file-link");
    for (var li = 0; li < staticLinks.length; li++) {
      vcBindFileLink(staticLinks[li]);
    }
    var muteBtns = vcWideRoot.querySelectorAll(".vc-mute-btn");
    for (var mi = 0; mi < muteBtns.length; mi++) {
      (function(btn){
        btn.addEventListener("click", function(){
          var cid = btn.getAttribute("data-concept-id") || "";
          var cardEl = document.getElementById("vcConceptCard_" + vcSafeId(cid));
          var isMuted = vcState.mutedIds.indexOf(cid) !== -1;
          if (isMuted) {
            vcState.mutedIds = vcState.mutedIds.filter(function(x){ return x !== cid; });
          } else {
            vcState.mutedIds.push(cid);
          }
          var nextMuted = !isMuted;
          btn.setAttribute("aria-pressed", nextMuted ? "true" : "false");
          btn.textContent = nextMuted ? "Show again" : "Already know this";
          if (cardEl) {
            cardEl.setAttribute("data-muted", nextMuted ? "true" : "false");
            if (cardEl.classList && cardEl.classList.toggle) cardEl.classList.toggle("is-muted", nextMuted);
            var bodies = cardEl.querySelectorAll ? cardEl.querySelectorAll(".vc-concept-body") : [];
            for (var bi = 0; bi < bodies.length; bi++) {
              if (nextMuted) {
                if (bodies[bi].setAttribute) bodies[bi].setAttribute("hidden", "");
                if (bodies[bi].style) bodies[bi].style.display = "none";
              } else {
                if (bodies[bi].removeAttribute) bodies[bi].removeAttribute("hidden");
                if (bodies[bi].style) bodies[bi].style.display = "block";
              }
            }
          }
        });
      })(muteBtns[mi]);
    }
  }

  var vcCopyBtn = document.getElementById("vcCopyPromptBtn");
  if (vcCopyBtn) {
    vcCopyBtn.addEventListener("click", function(){
      var noteEl = document.getElementById("vcLocalNoteInput");
      var noteText = noteEl && noteEl.value ? String(noteEl.value).trim() : "";
      var scopeTarget = vcState.filePath || vcState.nodeId || "current workspace changes";
      var promptText = "Follow up on " + scopeTarget + " (from offline brief): " + (noteText || "Explain the key changes and risks.");
      var previewEl = document.getElementById("vcPromptPreview");
      if (previewEl) {
        previewEl.textContent = promptText;
        if (previewEl.removeAttribute) previewEl.removeAttribute("hidden");
        if (previewEl.style) previewEl.style.display = "block";
      }
      vcCopyText(promptText, function(copied){
        vcShowToast(copied ? "Copied follow-up prompt for ZCode" : "Follow-up prompt ready below (copy unavailable)");
      });
    });
  }

  if (vcState.nodeId) {
    var initNode = vcFlowNodes.find(function(x){ return x.id === vcState.nodeId; });
    if (initNode) {
      var initRef = (initNode.anchor && initNode.anchor.ref) || (initNode.filePath ? initNode.filePath + ":1" : "");
      vcUpdateDetailCard((initNode.label || initNode.id) + " — " + (initNode.role || "Component"), initRef, initNode.filePath || "");
    }
  }
  vcSetNotch(vcState.notchId, false);
  vcRenderFlowCanvas();

  function rerenderVisuals(){
    renderDiagram();
    vcRenderFlowCanvas();
    if(drawFrame) drawFrame();
  }
  try {
    var mq = window.matchMedia("(prefers-color-scheme: light)");
    if (mq && typeof mq.addEventListener === "function") mq.addEventListener("change", rerenderVisuals);
    else if (mq && typeof mq.addListener === "function") mq.addListener(rerenderVisuals);
  } catch (e) {}
})();
</script>
</body>
</html>`;
}

export function saveStandaloneHtmlArtifact(workspaceRoot, panelState, options = {}) {
  const html = generateStandaloneHtmlArtifact(panelState, options);
  const outDir = process.env.ZCODE_VISUALIZATION_DIR || join(workspaceRoot, ".zcode", "vibe-debrief-artifacts");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fileName = `vibe-debrief-${stamp}.html`;
  const filePath = join(outDir, fileName);
  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(filePath, html, "utf8");
  } catch (err) {
    const targetPath = err?.path || filePath || outDir;
    const reason = err?.code || err?.message || "write error";
    throw new Error(`Export failed: cannot write HTML artifact to ${targetPath} (${reason})`);
  }
  return { filePath, fileName, bytes: Buffer.byteLength(html, "utf8") };
}

// ============================================================================
// ZCode Memory Persistence & Lightweight Gemini Model Discovery
// ============================================================================

export function resolveZCodeMemoryDirectory(workspaceRoot) {
  const home = getZCodeHomeDir();
  const projectsMemRoot = join(home, ".zcode", "cli", "memories", "projects");
  const wsSlug = basename(workspaceRoot || process.cwd())
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-");

  try {
    if (existsSync(projectsMemRoot)) {
      const dirs = readdirSync(projectsMemRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);

      const exactOrPrefix = dirs.find(
        (name) => name.toLowerCase() === wsSlug || name.toLowerCase().startsWith(`${wsSlug}-`)
      );
      if (exactOrPrefix) {
        const memDir = join(projectsMemRoot, exactOrPrefix, "memory");
        mkdirSync(memDir, { recursive: true });
        return memDir;
      }
    }
  } catch {
    // fallback below
  }

  const fallbackDir = join(projectsMemRoot, wsSlug, "memory");
  try {
    mkdirSync(fallbackDir, { recursive: true });
    return fallbackDir;
  } catch {
    const localFallback = join(workspaceRoot, ".zcode", "memory");
    mkdirSync(localFallback, { recursive: true });
    return localFallback;
  }
}

export function listZCodeMemories(workspaceRoot) {
  const memDir = resolveZCodeMemoryDirectory(workspaceRoot);
  const memoryIndexPath = join(memDir, "MEMORY.md");
  let indexContent = "";
  try {
    if (existsSync(memoryIndexPath)) {
      indexContent = readFileSync(memoryIndexPath, "utf8");
    }
  } catch {}
  return {
    memoryDir: memDir,
    memoryIndexPath,
    indexContent
  };
}

export function confirmAndSaveLessonToZCodeMemory(workspaceRoot, lessonInput) {
  const memDir = resolveZCodeMemoryDirectory(workspaceRoot);
  const slug = slugify(lessonInput.slug || lessonInput.title || "vibe-lesson");
  const fileName = `${slug}.md`;
  const filePath = join(memDir, fileName);
  const memoryIndexPath = join(memDir, "MEMORY.md");

  const title = applySte100Polish(String(lessonInput.title || "Confirmed Vibe Lesson").trim());
  const summary = applySte100Polish(String(lessonInput.summary || title).trim());
  const why = applySte100Polish(
    String(
      lessonInput.why || "Prevents repeat mistakes and keeps multi-project vibe coding fast."
    ).trim()
  );
  const howToApply = applySte100Polish(
    String(
      lessonInput.howToApply || "Apply this rule automatically on related code or similar bugs."
    ).trim()
  );
  const memType = lessonInput.memoryType === "project" ? "project" : "feedback";

  const markdownFileContent = [
    "---",
    `name: ${slug}`,
    `description: ${title.replace(/:/g, " -")}`,
    "metadata:",
    `  type: ${memType}`,
    "---",
    "",
    summary,
    "",
    `**Why:** ${why}`,
    `**How to apply:** ${howToApply}`,
    ""
  ].join("\n");

  mkdirSync(memDir, { recursive: true });
  writeFileSync(filePath, markdownFileContent, "utf8");

  const pointerLine = `- [${title}](${fileName}) — ${summary.slice(0, 110)}${summary.length > 110 ? "…" : ""}`;
  let existingIndex = "";
  if (existsSync(memoryIndexPath)) {
    try {
      existingIndex = readFileSync(memoryIndexPath, "utf8");
    } catch {}
  }

  const lines = existingIndex
    .split(/\r?\n/)
    .filter((line) => !line.includes(`(${fileName})`));

  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }
  lines.push(pointerLine);
  writeFileSync(memoryIndexPath, lines.join("\n") + "\n", "utf8");

  const state = loadPersistedState(workspaceRoot);
  const currentDebrief = state.currentDebrief || {};
  const existingLessons = Array.isArray(currentDebrief.lessonsLearned) ? currentDebrief.lessonsLearned : [];
  let matched = false;
  const updatedLessons = existingLessons.map((l) => {
    if (l.id === lessonInput.id || l.slug === slug) {
      matched = true;
      return { ...l, slug, title, summary, why, howToApply, confirmed: true, savedMemoryPath: filePath };
    }
    return l;
  });
  if (!matched) {
    updatedLessons.unshift({
      id: lessonInput.id || `lesson-${Date.now()}`,
      slug,
      title,
      summary,
      why,
      howToApply,
      memoryType: memType,
      confirmed: true,
      savedMemoryPath: filePath
    });
  }

  const confirmedRecord = {
    id: lessonInput.id || `confirmed-${Date.now()}`,
    slug,
    title,
    summary,
    why,
    howToApply,
    memoryType: memType,
    savedMemoryPath: filePath,
    memoryIndexPath,
    confirmedAt: new Date().toISOString()
  };

  const prevConfirmed = (state.confirmedLessons || []).filter((c) => c.slug !== slug);
  savePersistedState(workspaceRoot, {
    currentDebrief: {
      ...currentDebrief,
      lessonsLearned: updatedLessons
    },
    confirmedLessons: [confirmedRecord, ...prevConfirmed].slice(0, 50)
  });

  return confirmedRecord;
}

// ============================================================================
// Story 5.3 (AD-5 / AD-13 / AD-17): Model-Agnostic Cheapest Model & Visual Plugin Discovery
// ============================================================================

export function discoverCheapestEnabledModels(options = {}) {
  const home =
    options && typeof options === "object" && options.homeDir
      ? String(options.homeDir).trim()
      : getZCodeHomeDir();
  const zcodeV2Dir = join(home, ".zcode", "v2");
  const providerCfgPath = join(zcodeV2Dir, "provider_config.json");
  const settingPath = join(zcodeV2Dir, "setting.json");
  const credsPath = join(zcodeV2Dir, "credentials.json");

  const readJson = (p) => {
    try {
      return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
    } catch {
      return {};
    }
  };

  const personalCfg = readJson(providerCfgPath);
  const settingCfg = readJson(settingPath);
  const credsCfg = readJson(credsPath);
  const discovered = [];
  const seen = new Set();

  const personalModelRules = [
    ...(personalCfg?.config?.modelConfigRules?.providerModelRules || []),
    ...(personalCfg?.config?.modelConfigRules?.manualProviderModelRules || []),
    ...(personalCfg?.modelConfigRules?.providerModelRules || []),
    ...(personalCfg?.modelConfigRules?.manualProviderModelRules || [])
  ];
  const disabledModelKeys = new Set(
    personalModelRules
      .filter((m) => m?.enabled === false || m?.config?.enabled === false || m?.config?.visibility === "hidden")
      .map((m) => `${m.providerId}/${m.modelId || m.id}`)
  );

  const addCandidate = (providerId, rawModelId, providerName) => {
    const cleanProviderId = String(providerId || "").trim();
    const cleanModelId = String(rawModelId || "").trim();
    if (!cleanProviderId || !cleanModelId) return;
    const modelId = cleanModelId.startsWith(`${cleanProviderId}/`)
      ? cleanModelId.slice(cleanProviderId.length + 1)
      : cleanModelId;
    if (!modelId) return;

    const fullId = `${cleanProviderId}/${modelId}`;
    if (seen.has(fullId) || disabledModelKeys.has(fullId)) return;

    const low = modelId.toLowerCase();
    // Skip non-text / media / embedding / moderation models
    if (/image|imagen|veo|dall-e|audio|tts|whisper|embed|rerank|moderation/i.test(low)) return;
    // Skip heavy flagship reasoning / frontier models unless explicitly mini/nano/flash/haiku/lite
    if (
      /\b(opus|sonnet|gpt-4-turbo|o1-pro|o3-pro|deepseek-reasoner|deepseek-r1)\b/i.test(low) &&
      !/mini|nano|flash|haiku|lite|distill|[0-9]+b\b/i.test(low)
    ) {
      return;
    }

    const isCheapTier =
      /argon|flash|hydrogen|haiku|mini|nano|turbo|lite|light|fast|small|air|spark|instant|deepseek-chat|[0-9]+b\b/i.test(
        low
      );
    if (!isCheapTier) return;

    seen.add(fullId);

    let score = 0;
    if (/gemini-4-argon$/i.test(low) || /gemini-3\.8-flash$/i.test(low)) score += 10;
    else if (/nano/i.test(low) && !/lite|xhigh|high/i.test(low)) score += 9;
    else if (/argon|flash|haiku|mini/i.test(low) && !/lite|xhigh|high/i.test(low)) score += 8;
    else if (/argon-medium|flash-medium|haiku-medium|mini-medium/i.test(low)) score += 7;
    else if (/argon|flash|haiku|nano|mini/i.test(low)) score += 5;
    else if (/turbo|air|small|fast|light|instant|spark|deepseek-chat|[0-9]+b\b/i.test(low)) score += 4;
    else if (/hydrogen$/i.test(low) || /hydrogen-medium$/i.test(low)) score += 3;
    else if (/lite/i.test(low)) score += 5;
    if (/xhigh|max|lite/i.test(low)) score -= 3;
    if (score <= 0) return;

    discovered.push({
      id: fullId,
      modelId,
      providerId: cleanProviderId,
      providerName: providerName || cleanProviderId,
      score
    });
  };

  const subInfo = credsCfg?.subscriptionInfo || {};
  for (const sub of settingCfg?.subscriptions || []) {
    if (sub?.enabled === false) continue;
    const pid = `account:${sub.id}`;
    const models = subInfo?.[sub.id]?.models || sub?.models || [];
    for (const m of models) {
      if (m && typeof m === "object" && (m.enabled === false || m.disabled === true)) continue;
      const mid = typeof m === "string" ? m : m?.id || m?.modelId;
      if (mid) addCandidate(pid, mid, sub.name || sub.id);
    }
  }

  const personalProviderRules =
    personalCfg?.config?.providerConfigRules?.providerRules ||
    personalCfg?.providerConfigRules?.providerRules ||
    personalCfg?.providers ||
    [];

  for (const pr of personalProviderRules) {
    const pid = pr?.providerId || pr?.id;
    if (!pid) continue;
    const pConfig = pr.config || pr;
    if (pr.enabled === false || pConfig.enabled === false || pConfig.visibility === "hidden") continue;
    if (pConfig.access?.type === "api-key" && !String(pConfig.access?.apiKey || "").trim()) continue;
    const mids = [
      ...(pConfig.modelOrder || []),
      ...(pConfig.personalModelIds || []),
      ...(pConfig.builtinModelIds || []),
      ...(Array.isArray(pConfig.models)
        ? pConfig.models
            .filter((m) => !(m && typeof m === "object" && (m.enabled === false || m.disabled === true)))
            .map((m) => (typeof m === "string" ? m : m?.id || m?.modelId))
        : []),
      ...personalModelRules
        .filter((m) => m.providerId === pid && m?.enabled !== false && m?.config?.enabled !== false)
        .map((m) => m.modelId || m.id)
    ];
    for (const mid of mids) {
      if (mid) addCandidate(pid, mid, pr.providerName || pr.name || pid);
    }
  }

  discovered.sort((a, b) => b.score - a.score);
  return discovered;
}

// Backward-compatible export alias retained per AD-5 / R17.
export const discoverLightweightGeminiModels = discoverCheapestEnabledModels;

function resolveVisualPluginTokens(rawToken) {
  const raw = String(rawToken || "").toLowerCase().trim();
  if (!raw) return [];
  const withoutMarketplace = raw.split("@")[0].trim();
  if (!withoutMarketplace) return [];

  const matches = [];
  if (/(?:^|[/\\_:.-])excalidraw(?:$|[/\\_:.-])/.test(withoutMarketplace)) {
    matches.push("excalidraw");
  }
  if (/(?:^|[/\\_:.-])visualize(?:$|[/\\_:.-])/.test(withoutMarketplace)) {
    matches.push("visualize");
  }
  if (/(?:^|[/\\_:.-])vectorcraft(?:$|[/\\_:.-])/.test(withoutMarketplace)) {
    matches.push("vectorcraft");
  }
  if (/(?:^|[/\\_:.-])designcraft(?:$|[/\\_:.-])/.test(withoutMarketplace)) {
    matches.push("designcraft");
  }
  // Map the official ZCode "design" plugin bundle (or plugin_design server) to
  // both "vectorcraft" and "designcraft" without false-matching "designcraft" or "bmad-agent-ux-designer".
  if (
    /(?:^|[/\\:])design(?:$|[/\\:])/.test(withoutMarketplace) ||
    /^(?:mcp__)?plugin[_-]+design(?:[_-]+design)?$/.test(withoutMarketplace)
  ) {
    matches.push("vectorcraft", "designcraft");
  }
  return matches;
}

export function discoverInstalledVisualPlugins(workspaceOrOptions = "") {
  const workspaceRoot =
    typeof workspaceOrOptions === "string"
      ? workspaceOrOptions.trim()
      : String(workspaceOrOptions?.workspaceRoot || "").trim();
  const home =
    workspaceOrOptions && typeof workspaceOrOptions === "object" && workspaceOrOptions.homeDir
      ? String(workspaceOrOptions.homeDir).trim()
      : getZCodeHomeDir();

  const found = new Set();
  const disabledPluginNames = new Set();

  const readJsonSafe = (p) => {
    try {
      return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
    } catch {
      return null;
    }
  };

  const recordToken = (token) => {
    for (const target of resolveVisualPluginTokens(token)) {
      found.add(target);
    }
  };

  const inspectMcpJsonFile = (mcpPath) => {
    if (!mcpPath) return;
    const data = readJsonSafe(mcpPath);
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const serversObj =
      (data.mcpServers && typeof data.mcpServers === "object" && data.mcpServers) ||
      (data.servers && typeof data.servers === "object" && data.servers) ||
      data;
    for (const [serverKey, serverCfg] of Object.entries(serversObj)) {
      if (serverKey === "mcpServers" || serverKey === "servers") continue;
      if (serverCfg && typeof serverCfg === "object" && (serverCfg.enabled === false || serverCfg.disabled === true)) {
        continue;
      }
      recordToken(serverKey);
    }
  };

  const inspectSkillsDir = (skillsDir) => {
    if (!skillsDir) return;
    try {
      if (!existsSync(skillsDir)) return;
      const entries = readdirSync(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          recordToken(entry.name);
        } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
          recordToken(entry.name.replace(/\.md$/i, ""));
        }
      }
    } catch {
      // ignore unreadable skills directory
    }
  };

  const readPluginManifest = (dirPath) =>
    readJsonSafe(join(dirPath, ".zcode-plugin", "plugin.json")) ||
    readJsonSafe(join(dirPath, "plugin.json"));

  const isManifestDisabled = (manifest) =>
    Boolean(manifest && typeof manifest === "object" && (manifest.enabled === false || manifest.disabled === true));

  const inspectPluginDirectory = (pluginDir, dirNameHint = "") => {
    if (!pluginDir) return;
    const manifest = readPluginManifest(pluginDir);
    if (isManifestDisabled(manifest)) return;

    let subDirs = [];
    try {
      subDirs = readdirSync(pluginDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch {}

    // If version subdirectories carry manifests and every manifest is disabled, skip this plugin.
    const subManifests = subDirs.map((d) => readPluginManifest(join(pluginDir, d.name))).filter(Boolean);
    if (subManifests.length > 0 && subManifests.every(isManifestDisabled)) {
      return;
    }

    if (manifest && typeof manifest === "object") {
      recordToken(manifest.name || manifest.id || dirNameHint);
    } else if (dirNameHint) {
      recordToken(dirNameHint);
    }
    inspectMcpJsonFile(join(pluginDir, ".mcp.json"));
    inspectSkillsDir(join(pluginDir, "skills"));

    for (const sub of subDirs) {
      const subPath = join(pluginDir, sub.name);
      const subManifest = readPluginManifest(subPath);
      if (isManifestDisabled(subManifest)) continue;
      if (subManifest && typeof subManifest === "object") {
        recordToken(subManifest.name || subManifest.id);
      }
      inspectMcpJsonFile(join(subPath, ".mcp.json"));
      inspectSkillsDir(join(subPath, "skills"));
    }
  };

  // 1. Inspect ~/.zcode/cli/plugins/ (installed_plugins.json, direct folders, cache/, marketplaces/)
  if (home) {
    const pluginsRoot = join(home, ".zcode", "cli", "plugins");
    try {
      if (existsSync(pluginsRoot)) {
        for (const manifestFile of ["installed_plugins.json", "plugins.json"]) {
          const parsed = readJsonSafe(join(pluginsRoot, manifestFile));
          if (!parsed) continue;
          const list = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed.plugins)
            ? parsed.plugins
            : Array.isArray(parsed.installed)
            ? parsed.installed
            : typeof parsed === "object"
            ? Object.entries(parsed)
                .filter(([k]) => k !== "version")
                .map(([k, v]) => (v && typeof v === "object" ? { name: k, ...v } : k))
            : [];
          for (const item of list) {
            if (typeof item === "string") {
              recordToken(item);
              continue;
            }
            if (!item || typeof item !== "object") continue;
            const rawName = String(item.name || item.id || item.pluginId || item.source?.path || "")
              .toLowerCase()
              .split("@")[0]
              .trim();
            if (item.enabled === false || item.disabled === true) {
              if (rawName) disabledPluginNames.add(rawName);
              continue;
            }
            if (rawName) disabledPluginNames.delete(rawName);
            recordToken(item.name);
            recordToken(item.id);
            recordToken(item.pluginId);
            recordToken(item.source?.path);
          }
        }

        const scanPluginContainer = (containerDir, depth = 0) => {
          if (depth > 3) return;
          let entries = [];
          try {
            if (!existsSync(containerDir)) return;
            entries = readdirSync(containerDir, { withFileTypes: true });
          } catch {
            return;
          }
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const lowerName = entry.name.toLowerCase();
            if (lowerName === "data") continue;
            const fullPath = join(containerDir, entry.name);
            if (lowerName === "cache" || lowerName === "marketplaces" || lowerName === "plugins") {
              scanPluginContainer(fullPath, depth + 1);
              continue;
            }
            if (disabledPluginNames.has(lowerName)) continue;

            const tokens = resolveVisualPluginTokens(entry.name);
            if (tokens.length > 0) {
              inspectPluginDirectory(fullPath, entry.name);
            } else {
              // Could be a marketplace container (e.g. cache/zcode-plugins-official/)
              const manifest = readPluginManifest(fullPath);
              if (manifest && !isManifestDisabled(manifest)) {
                inspectPluginDirectory(fullPath, "");
              }
              scanPluginContainer(fullPath, depth + 1);
            }
          }
        };

        scanPluginContainer(pluginsRoot, 0);
      }
    } catch {
      // ignore plugin discovery filesystem errors
    }

    inspectMcpJsonFile(join(home, ".mcp.json"));
    inspectMcpJsonFile(join(home, ".zcode", ".mcp.json"));
    inspectMcpJsonFile(join(home, ".zcode", "mcp.json"));
    inspectSkillsDir(join(home, ".zcode", "skills"));
    inspectSkillsDir(join(home, ".agents", "skills"));
  }

  // 2. Inspect workspace .mcp.json and project skills (skills/, .zcode/skills/, .agents/skills/)
  if (workspaceRoot) {
    inspectMcpJsonFile(join(workspaceRoot, ".mcp.json"));
    inspectMcpJsonFile(join(workspaceRoot, ".zcode", ".mcp.json"));
    inspectMcpJsonFile(join(workspaceRoot, ".zcode", "mcp.json"));
    inspectSkillsDir(join(workspaceRoot, "skills"));
    inspectSkillsDir(join(workspaceRoot, ".zcode", "skills"));
    inspectSkillsDir(join(workspaceRoot, ".agents", "skills"));
  }

  return VALID_TARGET_PLUGINS.filter((plugin) => found.has(plugin));
}

const ENTRY_FILE_CANDIDATES = [
  "src/index.ts",
  "src/index.tsx",
  "src/index.mjs",
  "src/index.js",
  "src/main.ts",
  "src/main.tsx",
  "src/main.mjs",
  "src/main.js",
  "src/app.ts",
  "src/app.tsx",
  "src/app.mjs",
  "src/app.js",
  "src/server.ts",
  "src/server.mjs",
  "src/server.js",
  "app/page.tsx",
  "app/page.js",
  "index.ts",
  "index.mjs",
  "index.js",
  "main.ts",
  "main.mjs",
  "main.js",
  "app.ts",
  "app.mjs",
  "app.js",
  "server.ts",
  "server.mjs",
  "server.js",
  "main.py",
  "app.py",
  "src/main.py",
  "main.go",
  "cmd/main.go",
  "src/main.rs",
  "src/lib.rs"
];

function hasGitMarker(workspaceRoot) {
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim()) return false;
  let dir = resolve(workspaceRoot);
  while (true) {
    if (existsSync(join(dir, ".git"))) return true;
    const parent = dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

function normalizeOverviewSentence(text, maxLen = 180) {
  const cleaned = String(text || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const firstSentenceMatch = cleaned.match(/^(.+?[.!?])(?:\s|$)/);
  let sentence = firstSentenceMatch ? firstSentenceMatch[1].trim() : cleaned;
  if (sentence.length > maxLen) {
    sentence = sentence.slice(0, maxLen - 1).trimEnd().replace(/[,;:\-]+$/, "") + ".";
  }
  if (!/[.!?]$/.test(sentence)) {
    sentence += ".";
  }
  return sentence;
}

function extractReadmeLeadSentence(workspaceRoot, files) {
  const readmeFile = files.find(
    (f) => !f.relPath.includes("/") && /^readme(?:\.(?:md|markdown|txt|rst))?$/i.test(f.name)
  );
  if (!readmeFile) return "";
  const res = readLiveFile(workspaceRoot, readmeFile.relPath, { includeSha: false, maxBytes: 16384 });
  if (!res.exists || !res.content) return "";

  const lines = res.content.split(/\r?\n/);
  let inFence = false;
  const paragraphLines = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^```|^~~~/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!line) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    if (
      /^#{1,6}\s/.test(line) ||
      /^!\[/.test(line) ||
      /^\[!\[/.test(line) ||
      /^<[^>]+>/.test(line) ||
      /^[-=*_]{3,}$/.test(line) ||
      /^\|/.test(line) ||
      /^>\s*$/.test(line)
    ) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    paragraphLines.push(line.replace(/^>\s*/, ""));
    if (paragraphLines.join(" ").length >= 160) break;
  }

  return normalizeOverviewSentence(paragraphLines.join(" "));
}

function readPackageMetadata(workspaceRoot, files) {
  const hasPkg = files.some((f) => f.relPath === "package.json");
  if (!hasPkg) return { description: "", entryCandidates: [] };
  const res = readLiveFile(workspaceRoot, "package.json", { includeSha: false, maxBytes: 32768 });
  if (!res.exists || !res.content) return { description: "", entryCandidates: [] };
  try {
    const pkg = JSON.parse(res.content);
    const description = typeof pkg.description === "string" ? normalizeOverviewSentence(pkg.description) : "";
    const entryCandidates = [];
    for (const field of [pkg.main, pkg.module]) {
      if (typeof field === "string" && field.trim()) {
        entryCandidates.push(field.trim().replace(/^\.\//, "").replace(/\\/g, "/"));
      }
    }
    if (typeof pkg.bin === "string" && pkg.bin.trim()) {
      entryCandidates.push(pkg.bin.trim().replace(/^\.\//, "").replace(/\\/g, "/"));
    } else if (pkg.bin && typeof pkg.bin === "object") {
      for (const val of Object.values(pkg.bin)) {
        if (typeof val === "string" && val.trim()) {
          entryCandidates.push(val.trim().replace(/^\.\//, "").replace(/\\/g, "/"));
          break;
        }
      }
    }
    return { description, entryCandidates };
  } catch {
    return { description: "", entryCandidates: [] };
  }
}

function detectEntryFiles(files, pkgEntryCandidates = []) {
  const fileSet = new Set(files.map((f) => f.relPath));
  const entries = [];
  const pushUnique = (relPath) => {
    if (relPath && fileSet.has(relPath) && !entries.includes(relPath)) {
      entries.push(relPath);
    }
  };
  for (const cand of pkgEntryCandidates) pushUnique(cand);
  for (const cand of ENTRY_FILE_CANDIDATES) {
    if (entries.length >= 3) break;
    pushUnique(cand);
  }
  return entries.slice(0, 3);
}

function scanLatestFileMtime(root, files, maxFiles = 200) {
  let latestMs = -1;
  let latestFile = null;
  const limit = Math.min(files.length, maxFiles);
  for (let i = 0; i < limit; i++) {
    const relPath = files[i].relPath;
    try {
      const s = statSync(join(root, relPath));
      if (s.isFile() && Number.isFinite(s.mtimeMs) && s.mtimeMs > latestMs) {
        latestMs = s.mtimeMs;
        latestFile = relPath;
      }
    } catch {
      // Skip unreadable or transiently removed files
    }
  }
  return {
    latestModifiedAt: latestMs >= 0 ? new Date(latestMs).toISOString() : null,
    latestFile
  };
}

function formatStackLabel(projectType) {
  const parts = [];
  if (projectType?.framework && projectType.framework !== "none") {
    parts.push(projectType.framework);
  }
  if (projectType?.language && projectType.language !== "unknown") {
    parts.push(projectType.language);
  }
  if (projectType?.buildTool && projectType.buildTool !== "none" && !parts.includes(projectType.buildTool)) {
    parts.push(projectType.buildTool);
  }
  return parts.length > 0 ? parts.join(" / ") : "code";
}

/**
 * Pure, zero-AI, read-only Day-1 repository overview derivation.
 * Guards all git invocations behind an ancestor `.git` marker check so
 * git-less workspaces spawn zero git subprocesses and fall back cleanly
 * to bounded file-mtime metadata.
 */
export function deriveRepoOverview(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt = typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim() ? resolve(workspaceRoot) : null;
  const repoName = String(opts.projectName || (safeRoot ? basename(safeRoot) : "") || "workspace").trim() || "workspace";

  if (!safeRoot || !existsSync(safeRoot)) {
    return {
      repoName,
      hasGit: false,
      gitUnavailable: false,
      anchorMode: "mtime",
      branch: null,
      shortHash: null,
      headSha: null,
      anchorLabel: "Local folder · no files yet",
      latestModifiedAt: null,
      latestFile: null,
      fileCount: 0,
      topLevelDirs: [],
      entryFiles: [],
      projectType: { language: "unknown", framework: "none", buildTool: "none", packageManager: "none" },
      recentCommits: [],
      isEmpty: true,
      isTrivial: false,
      stateKind: "empty",
      honestyNote: "No project files yet — patterns and summaries appear automatically once files are added.",
      summary:
        "This workspace has no project files yet. Add your first source files or a README and VibeCompass will map the project automatically.",
      freshness: {
        status: "live",
        stale: false,
        reason: null,
        checkedAt
      }
    };
  }

  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const files = Array.isArray(structure.files) ? structure.files : [];
  const dirs = Array.isArray(structure.dirs) ? structure.dirs : [];
  const fileCount = files.length;
  const topLevelDirs = dirs.filter((d) => !d.includes("/")).slice(0, 6);
  const projectType = classifyProjectType(safeRoot);
  const pkgMeta = readPackageMetadata(safeRoot, files);
  const entryFiles = detectEntryFiles(files, pkgMeta.entryCandidates);
  const readmeLead = extractReadmeLeadSentence(safeRoot, files);
  const { latestModifiedAt, latestFile } = scanLatestFileMtime(safeRoot, files);

  const hasGit = hasGitMarker(safeRoot);
  let gitUnavailable = false;
  let branch = null;
  let headSha = null;
  let shortHash = null;
  let recentCommits = [];
  let dirtyCount = 0;

  if (hasGit) {
    const gitStatus = getGitStatus(safeRoot);
    if (!gitStatus) {
      gitUnavailable = true;
    } else {
      branch = gitStatus.branch || null;
      dirtyCount = Array.isArray(gitStatus.files) ? gitStatus.files.length : 0;
      const timeline = buildChangeTimeline(safeRoot, { maxCommits: 5, sinceDays: 0 });
      recentCommits = (timeline.commits || []).slice(0, 5).map((c) => ({
        hash: c.hash,
        shortHash: typeof c.hash === "string" ? c.hash.slice(0, 7) : "",
        subject: c.subject || "",
        date: c.date || null
      }));
      if (recentCommits.length > 0 && recentCommits[0].hash) {
        headSha = recentCommits[0].hash;
        shortHash = recentCommits[0].shortHash;
      }
    }
  }

  const anchorMode = hasGit && !gitUnavailable && shortHash ? "git" : "mtime";
  let anchorLabel;
  if (anchorMode === "git") {
    anchorLabel = `${branch || "HEAD"} · ${shortHash}`;
  } else if (gitUnavailable) {
    anchorLabel = latestFile
      ? `Local files · git unavailable · ${latestFile}`
      : "Local files · git unavailable";
  } else if (hasGit) {
    anchorLabel = `${branch || "main"} · disk files (no commits yet)`;
  } else if (latestModifiedAt) {
    const dateStamp = latestModifiedAt.slice(0, 10);
    anchorLabel = latestFile
      ? `Local folder · updated ${dateStamp} (${latestFile})`
      : `Local folder · updated ${dateStamp}`;
  } else {
    anchorLabel = "Local folder · no files yet";
  }

  const isEmpty = fileCount === 0;
  const isTrivial = !isEmpty && fileCount <= 2;
  const stateKind = isEmpty ? "empty" : isTrivial ? "trivial" : "ready";

  let honestyNote = null;
  let sentence1 = "";
  let sentence2 = "";

  if (isEmpty) {
    honestyNote = "No project files yet — patterns and summaries appear automatically once files are added.";
    sentence1 = `${repoName} has no project files yet.`;
    sentence2 = hasGit && !gitUnavailable && !shortHash
      ? "Git is initialized with no commits yet, and VibeCompass will map the codebase as soon as files are added."
      : "Add your first source files or a README and VibeCompass will map the project automatically.";
  } else if (isTrivial) {
    honestyNote = "Small starter workspace — deeper structure and concept patterns appear as the codebase grows.";
    const fileNames = files.map((f) => f.relPath).join(" and ");
    sentence1 =
      readmeLead ||
      pkgMeta.description ||
      `${repoName} is a starter workspace containing ${fileCount === 1 ? "1 file" : `${fileCount} files`} (${fileNames}).`;
    if (hasGit && !gitUnavailable && shortHash && recentCommits[0]?.subject) {
      sentence2 = `Latest commit on ${branch || "HEAD"} is "${recentCommits[0].subject}", with more patterns emerging as files are added.`;
    } else if (hasGit && !gitUnavailable && !shortHash) {
      sentence2 = "No commits exist yet, so the overview is anchored to the current files on disk.";
    } else if (gitUnavailable) {
      sentence2 = "Git is currently unavailable, so the overview is anchored to local file timestamps on disk.";
    } else {
      sentence2 = `Anchored to local file timestamps${latestFile ? ` (most recently updated: ${latestFile})` : ""} while the workspace grows.`;
    }
  } else {
    const stackLabel = formatStackLabel(projectType);
    const dirClause =
      topLevelDirs.length > 0
        ? ` organized around ${topLevelDirs.slice(0, 3).join(", ")}`
        : "";
    sentence1 =
      readmeLead ||
      pkgMeta.description ||
      `${repoName} is a ${stackLabel} workspace with ${fileCount} files${dirClause}.`;

    const entryClause =
      entryFiles.length > 0
        ? `Main entry ${entryFiles.length === 1 ? "file is" : "files are"} ${entryFiles.slice(0, 2).join(" and ")}`
        : `Tracks ${fileCount} source and project files on disk`;

    if (hasGit && !gitUnavailable && shortHash && recentCommits[0]?.subject) {
      const dirtyNote = dirtyCount > 0 ? ` (${dirtyCount} uncommitted on disk)` : "";
      sentence2 = `${entryClause}, with latest commit "${recentCommits[0].subject}"${dirtyNote}.`;
    } else if (hasGit && !gitUnavailable && !shortHash) {
      sentence2 = `${entryClause}; git has no commits yet, so tracking is anchored to file timestamps on disk.`;
    } else if (gitUnavailable) {
      sentence2 = `${entryClause}; git is unavailable, so tracking is anchored to local file timestamps.`;
    } else {
      sentence2 = `${entryClause}, anchored to local file timestamps${latestFile ? ` (latest: ${latestFile})` : ""}.`;
    }
  }

  const summary = `${normalizeOverviewSentence(sentence1)} ${normalizeOverviewSentence(sentence2)}`.trim();

  let overviewFreshness;
  if (gitUnavailable) {
    overviewFreshness = {
      status: "degraded",
      stale: true,
      reason: "git-unavailable",
      checkedAt
    };
  } else if (opts.panelFreshness && typeof opts.panelFreshness === "object") {
    overviewFreshness = {
      status: opts.panelFreshness.status || "live",
      stale: Boolean(opts.panelFreshness.stale),
      reason: opts.panelFreshness.surfaces?.currentDebrief?.reason || null,
      checkedAt
    };
  } else {
    overviewFreshness = {
      status: "live",
      stale: false,
      reason: null,
      checkedAt
    };
  }

  return {
    repoName,
    hasGit,
    gitUnavailable,
    anchorMode,
    branch,
    shortHash,
    headSha,
    anchorLabel,
    latestModifiedAt,
    latestFile,
    fileCount,
    topLevelDirs,
    entryFiles,
    projectType,
    recentCommits,
    isEmpty,
    isTrivial,
    stateKind,
    honestyNote,
    summary,
    freshness: overviewFreshness
  };
}

function buildMilestoneScopeSummary(distinctFiles) {
  const count = distinctFiles.length;
  const areas = [];
  const seenAreas = new Set();
  for (const relPath of distinctFiles) {
    const parts = relPath.split("/").filter(Boolean);
    let area = "root";
    if (parts.length > 2 && (parts[0] === "src" || parts[0] === "app" || parts[0] === "lib")) {
      area = parts[1];
    } else if (parts.length > 1) {
      area = parts[0];
    }
    if (!seenAreas.has(area)) {
      seenAreas.add(area);
      areas.push(area);
    }
  }
  const nonRootAreas = areas.filter((a) => a !== "root");
  if (nonRootAreas.length === 0) {
    return `${count} files updated in project root`;
  }
  if (nonRootAreas.length === 1) {
    return `${count} files updated in ${nonRootAreas[0]}`;
  }
  if (nonRootAreas.length === 2) {
    return `${count} files updated across ${nonRootAreas[0]} and ${nonRootAreas[1]}`;
  }
  return `${count} files updated across ${nonRootAreas[0]}, ${nonRootAreas[1]} and ${nonRootAreas.length - 2} more`;
}

export function evaluateMilestoneRhythm(options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const rawTouched = Array.isArray(opts.touchedFiles) ? opts.touchedFiles : [];
  const turnCount =
    typeof opts.turnCount === "number" && Number.isFinite(opts.turnCount)
      ? Math.floor(opts.turnCount)
      : 0;
  const minFiles =
    typeof opts.milestoneMinFiles === "number" &&
    Number.isFinite(opts.milestoneMinFiles) &&
    opts.milestoneMinFiles > 0
      ? Math.floor(opts.milestoneMinFiles)
      : RHYTHM_THRESHOLDS.milestoneMinFiles;
  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const prevRhythm = normalizeRhythmState(opts.rhythm);

  if (prevRhythm.lastMilestoneTurn !== null && prevRhythm.lastMilestoneTurn === turnCount) {
    return {
      triggered: false,
      signal: prevRhythm.activeSignal,
      rhythm: prevRhythm,
      clearResumeRecap: false
    };
  }

  const seen = new Set();
  const distinctFiles = [];
  for (const item of rawTouched) {
    if (typeof item !== "string") continue;
    const normalized = item.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized) continue;
    if (normalized === ".zcode" || normalized.startsWith(".zcode/")) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    distinctFiles.push(normalized);
  }

  if (distinctFiles.length < minFiles) {
    return {
      triggered: false,
      signal: null,
      rhythm: {
        ...prevRhythm,
        mode: "quiet",
        activeSignal: null
      },
      clearResumeRecap: true
    };
  }

  const createdAt = new Date(nowMs).toISOString();
  const scopeSummary = buildMilestoneScopeSummary(distinctFiles);
  const signal = {
    id: `milestone-${turnCount}-${nowMs}`,
    kind: "milestone",
    createdAt,
    turnCount,
    fileCount: distinctFiles.length,
    touchedFiles: distinctFiles.slice(0, RHYTHM_THRESHOLDS.maxSignalTouchedFiles),
    scopeSummary,
    headline: scopeSummary
  };

  return {
    triggered: true,
    signal,
    rhythm: {
      ...prevRhythm,
      mode: "milestone",
      activeSignal: signal,
      lastMilestoneTurn: turnCount
    },
    clearResumeRecap: true
  };
}

export function deriveResumeRecap(workspaceRoot, lastSessionAt, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const sinceIso = normalizeIsoTimestamp(lastSessionAt);
  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const generatedAt = new Date(nowMs).toISOString();
  const cap =
    typeof opts.maxCommits === "number" && Number.isFinite(opts.maxCommits) && opts.maxCommits > 0
      ? Math.min(RHYTHM_THRESHOLDS.maxResumeCommits, Math.floor(opts.maxCommits))
      : RHYTHM_THRESHOLDS.maxResumeCommits;

  if (!sinceIso || !hasGitMarker(workspaceRoot)) {
    return {
      headline: "Welcome back",
      summary: "No new commits since your last session.",
      since: sinceIso,
      generatedAt,
      commitCount: 0,
      commits: []
    };
  }

  const sinceMs = Date.parse(sinceIso);
  const timeline = buildChangeTimeline(workspaceRoot, { maxCommits: 50, sinceDays: 0 });
  const gapCommits = (Array.isArray(timeline?.commits) ? timeline.commits : []).filter((c) => {
    const ms = Date.parse(c?.date);
    return Number.isFinite(ms) && ms > sinceMs && ms <= nowMs;
  });

  const commitCount = gapCommits.length;
  const commits = gapCommits.slice(0, cap).map((c) => {
    const hash = String(c.hash || "").trim();
    return {
      hash,
      shortHash: hash.slice(0, 7),
      subject: String(c.subject || "").trim() || "Updated workspace files",
      date: normalizeIsoTimestamp(c.date) || String(c.date || "").trim() || null
    };
  });

  let headline = "Welcome back";
  let summary = "No new commits since your last session.";
  if (commitCount === 1) {
    headline = "Welcome back — 1 new commit";
    summary = "1 commit merged while you were away.";
  } else if (commitCount > 1 && commitCount <= cap) {
    headline = `Welcome back — ${commitCount} new commits`;
    summary = `${commitCount} commits merged while you were away.`;
  } else if (commitCount > cap) {
    headline = `Welcome back — ${commitCount} new commits`;
    summary = `Showing the ${cap} newest of ${commitCount} commits merged while you were away.`;
  }

  return {
    headline,
    summary,
    since: sinceIso,
    generatedAt,
    commitCount,
    commits
  };
}

export function evaluateColdStartRhythm(workspaceRoot, state, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const gapThreshold =
    typeof opts.coldStartGapMs === "number" &&
    Number.isFinite(opts.coldStartGapMs) &&
    opts.coldStartGapMs > 0
      ? opts.coldStartGapMs
      : RHYTHM_THRESHOLDS.coldStartGapMs;

  const prevRhythm = normalizeRhythmState(state?.rhythm);
  const lastSessionIso = normalizeIsoTimestamp(state?.lastSessionAt);
  const lastSessionMs = lastSessionIso ? Date.parse(lastSessionIso) : NaN;

  if (!Number.isFinite(lastSessionMs) || nowMs - lastSessionMs < gapThreshold) {
    return {
      triggered: false,
      lastSessionAt: nowIso,
      signal: null,
      rhythm: prevRhythm,
      resumeRecap: normalizeResumeRecap(state?.resumeRecap)
    };
  }

  const gapMs = nowMs - lastSessionMs;
  const resumeRecap = deriveResumeRecap(workspaceRoot, lastSessionIso, {
    nowMs,
    maxCommits: opts.maxCommits
  });
  const signal = {
    id: `cold-start-${nowMs}`,
    kind: "cold-start",
    createdAt: nowIso,
    since: lastSessionIso,
    gapMs,
    commitCount: resumeRecap.commitCount,
    headline: resumeRecap.headline,
    summary: resumeRecap.summary
  };

  return {
    triggered: true,
    lastSessionAt: nowIso,
    signal,
    rhythm: {
      ...prevRhythm,
      mode: "cold-start",
      activeSignal: signal,
      lastColdStartAt: nowIso
    },
    resumeRecap
  };
}

export function acknowledgeRhythmSignal(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const state = loadPersistedState(workspaceRoot);
  const rhythm = normalizeRhythmState(state.rhythm);
  const resumeRecap = normalizeResumeRecap(state.resumeRecap);

  if (!rhythm.activeSignal && !resumeRecap) {
    return {
      acknowledged: false,
      reason: "already-quiet",
      state
    };
  }

  const requestedSignalId =
    typeof opts.signalId === "string" && opts.signalId.trim() ? opts.signalId.trim() : null;
  if (requestedSignalId && rhythm.activeSignal && rhythm.activeSignal.id !== requestedSignalId) {
    return {
      acknowledged: false,
      reason: "signal-id-mismatch",
      state
    };
  }

  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const inspectedId = rhythm.activeSignal?.id || requestedSignalId || null;

  const saved = savePersistedState(workspaceRoot, {
    rhythm: {
      ...rhythm,
      mode: "quiet",
      activeSignal: null,
      lastInspectedSignalId: inspectedId,
      lastInspectedAt: nowIso
    },
    resumeRecap: null,
    lastSessionAt: nowIso
  });

  return {
    acknowledged: true,
    inspectedSignalId: inspectedId,
    state: saved
  };
}

export const CALM_HUD_PUBLISH_CONTRACT = Object.freeze({
  activeFields: Object.freeze([
    "moment",
    "milestone",
    "scopeSummary",
    "touchedFiles",
    "tldrHeadline",
    "responseType"
  ]),
  focalDeferredFields: Object.freeze([
    "diagram",
    "diagramSpec",
    "concepts",
    "lessonsLearned"
  ]),
  ignoredLegacyFields: Object.freeze([
    "persona",
    "ste100Mode",
    "bugReport",
    "implementationReport",
    "proofClaims",
    "uncertaintyAudit",
    "verificationChecklist",
    "explainerScenes",
    "complexityOverride",
    "realWorldAnalogy",
    "visualFlow",
    "verdict",
    "waitingOnYou",
    "choices",
    "xray",
    "microBlocks",
    "minimalMode",
    "heuristicConfidence",
    "rawQuote"
  ])
});

export function evaluatePublishRhythm(options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const rawMoment = typeof opts.moment === "string" ? opts.moment.trim().toLowerCase() : "";
  let moment = "routine";
  if (opts.milestone === true) {
    moment = "milestone";
  } else if (
    rawMoment === "routine" ||
    rawMoment === "milestone" ||
    rawMoment === "cold-start" ||
    rawMoment === "user-pull"
  ) {
    moment = rawMoment;
  }

  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const prevTurnCount =
    typeof opts.turnCount === "number" && Number.isFinite(opts.turnCount) && opts.turnCount >= 0
      ? Math.floor(opts.turnCount)
      : 0;
  const nextTurnCount = prevTurnCount + 1;
  const prevRhythm = normalizeRhythmState(opts.rhythm);

  const rawTouched = Array.isArray(opts.touchedFiles) ? opts.touchedFiles : [];
  const seen = new Set();
  const distinctFiles = [];
  for (const item of rawTouched) {
    if (typeof item !== "string") continue;
    const normalized = item.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized) continue;
    if (normalized === ".zcode" || normalized.startsWith(".zcode/")) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    distinctFiles.push(normalized);
  }

  if (moment === "routine" || moment === "user-pull") {
    return {
      moment,
      surfacesProactiveBanner: false,
      signal: null,
      rhythm: {
        ...prevRhythm,
        mode: "quiet",
        activeSignal: null
      },
      clearResumeRecap: moment === "routine"
    };
  }

  if (moment === "milestone") {
    const explicitScope = typeof opts.scopeSummary === "string" ? opts.scopeSummary.trim() : "";
    const headlineFallback = typeof opts.tldrHeadline === "string" ? opts.tldrHeadline.trim() : "";
    const scopeSummary =
      explicitScope ||
      (distinctFiles.length > 0 ? buildMilestoneScopeSummary(distinctFiles) : "") ||
      headlineFallback ||
      "Recent workspace changes ready to inspect";

    const signal = {
      id: `milestone-publish-${nextTurnCount}-${nowMs}`,
      kind: "milestone",
      createdAt: nowIso,
      turnCount: nextTurnCount,
      fileCount: distinctFiles.length,
      touchedFiles: distinctFiles.slice(0, RHYTHM_THRESHOLDS.maxSignalTouchedFiles),
      scopeSummary,
      headline: scopeSummary
    };

    return {
      moment: "milestone",
      surfacesProactiveBanner: true,
      signal,
      rhythm: {
        ...prevRhythm,
        mode: "milestone",
        activeSignal: signal,
        lastMilestoneTurn: nextTurnCount
      },
      clearResumeRecap: true
    };
  }

  const existingRecap = normalizeResumeRecap(opts.resumeRecap);
  const explicitScope = typeof opts.scopeSummary === "string" ? opts.scopeSummary.trim() : "";
  const headlineFallback = typeof opts.tldrHeadline === "string" ? opts.tldrHeadline.trim() : "";
  const headline = existingRecap?.headline || headlineFallback || "Welcome back";
  const summary =
    existingRecap?.summary ||
    explicitScope ||
    headlineFallback ||
    "Recent workspace updates ready to review.";

  const signal = {
    id: `cold-start-publish-${nowMs}`,
    kind: "cold-start",
    createdAt: nowIso,
    since: existingRecap?.since || normalizeIsoTimestamp(opts.lastSessionAt),
    gapMs: 0,
    commitCount: existingRecap?.commitCount || 0,
    headline,
    summary
  };

  return {
    moment: "cold-start",
    surfacesProactiveBanner: true,
    signal,
    rhythm: {
      ...prevRhythm,
      mode: "cold-start",
      activeSignal: signal,
      lastColdStartAt: nowIso
    },
    clearResumeRecap: false
  };
}

export function evaluateStopRhythm(workspaceRoot, state, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const nextTurnCount =
    typeof opts.nextTurnCount === "number" && Number.isFinite(opts.nextTurnCount)
      ? Math.floor(opts.nextTurnCount)
      : (state?.turnCount || 0) + 1;
  const nowMs =
    typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();

  const agentPublished = Boolean(state?.agentPublishedThisTurn && state?.currentDebrief);
  const prevRhythm = normalizeRhythmState(state?.rhythm);

  const milestone = evaluateMilestoneRhythm({
    touchedFiles: state?.recentTouchedFiles || [],
    turnCount: nextTurnCount,
    rhythm: state?.rhythm,
    nowMs,
    milestoneMinFiles: opts.milestoneMinFiles
  });

  const coldStart = !milestone.triggered
    ? evaluateColdStartRhythm(workspaceRoot, state, {
        nowMs,
        coldStartGapMs: opts.coldStartGapMs,
        maxCommits: opts.maxCommits
      })
    : {
        triggered: false,
        signal: null,
        rhythm: prevRhythm,
        resumeRecap: null
      };

  const preservingColdStartPublish =
    agentPublished &&
    !milestone.triggered &&
    prevRhythm.mode === "cold-start" &&
    Boolean(prevRhythm.activeSignal?.id?.startsWith("cold-start-publish-"));

  if (agentPublished) {
    let rhythm = milestone.rhythm;
    let resumeRecapPatch = milestone.clearResumeRecap ? { resumeRecap: null } : {};
    if (preservingColdStartPublish) {
      rhythm = prevRhythm;
      resumeRecapPatch = {};
    }
    return {
      shouldSynthesize: false,
      reason: "agent-published",
      agentPublished: true,
      milestone,
      coldStart,
      rhythm,
      resumeRecapPatch
    };
  }

  if (milestone.triggered) {
    return {
      shouldSynthesize: true,
      reason: "milestone",
      agentPublished: false,
      milestone,
      coldStart,
      rhythm: milestone.rhythm,
      resumeRecapPatch: { resumeRecap: null }
    };
  }

  if (coldStart.triggered) {
    return {
      shouldSynthesize: true,
      reason: "cold-start",
      agentPublished: false,
      milestone,
      coldStart,
      rhythm: coldStart.rhythm,
      resumeRecapPatch: { resumeRecap: coldStart.resumeRecap }
    };
  }

  return {
    shouldSynthesize: false,
    reason: "routine",
    agentPublished: false,
    milestone,
    coldStart,
    rhythm: milestone.rhythm,
    resumeRecapPatch: milestone.clearResumeRecap ? { resumeRecap: null } : {}
  };
}

// ============================================================================
// Story 14.1 — Live Change Inspector payload (zero-AI, 3 notch projections)
// ============================================================================

/** Hard bounds for the derived changeInspector payload (frozen contract). */
export const CHANGE_INSPECTOR_LIMITS = Object.freeze({
  maxSidebarNodes: 6,
  maxExpandedNodes: 16,
  maxHunksPerFile: 6,
  maxLinesPerHunk: 24,
  maxDetailedFiles: 24,
  maxImportScanFiles: 24,
  maxEdges: 12,
  maxBullets: 5
});

const CI_MAX_ANCHOR_BYTES = 1024 * 1024;

const CI_IDENTIFIER_KEYWORDS = new Set([
  "function", "class", "def", "func", "const", "let", "var", "static",
  "public", "private", "protected", "async", "export", "new", "return"
]);

const CI_IMPORT_LINE_RE = /(?:import\s+(?:[^'"]*\s+from\s+)?|require\s*\(\s*)["']([^"']+)["']/;

const CI_IMPORT_SUFFIXES = ["", ".js", ".mjs", ".cjs", ".ts", ".mts", ".tsx", ".jsx", "/index.js", "/index.mjs", "/index.ts"];

function ciLineCountFromContent(content) {
  const raw = String(content).split(/\r?\n/);
  return String(content).endsWith("\n") ? Math.max(1, raw.length - 1) : Math.max(1, raw.length);
}

/**
 * Read one workspace file once and cache everything anchor verification
 * needs: { exists, lineCount, content (text only; null for binary/oversized),
 * isBinary }. Binary files are counted from raw bytes without ever being
 * decoded; files over 1 MiB are marked unverifiable (lineCount 0). Never
 * spawns git (no blob SHA) and never writes.
 */
function ciReadFileForAnchors(safeRoot, cache, relPath) {
  const cached = cache.get(relPath);
  if (cached) return cached;
  let info = { exists: false, lineCount: 0, content: null, isBinary: false };
  const target = resolveWorkspacePath(safeRoot, relPath);
  if (target) {
    let stats = null;
    try {
      stats = statSync(target.abs);
    } catch {
      stats = null;
    }
    if (stats && stats.isFile()) {
      if (stats.size > CI_MAX_ANCHOR_BYTES) {
        info = { exists: true, lineCount: 0, content: null, isBinary: true };
      } else {
        const res = readLiveFile(safeRoot, target.rel, { includeSha: false, maxBytes: CI_MAX_ANCHOR_BYTES });
        if (res.exists) {
          if (res.content !== null) {
            info = { exists: true, lineCount: ciLineCountFromContent(res.content), content: res.content, isBinary: false };
          } else {
            try {
              const buf = readFileSync(target.abs);
              let count = 0;
              for (const byte of buf) if (byte === 10) count += 1;
              if (buf.length > 0 && buf[buf.length - 1] !== 10) count += 1;
              info = { exists: true, lineCount: Math.max(1, count), content: null, isBinary: true };
            } catch {
              // Keep the not-found shape.
            }
          }
        }
      }
    }
  }
  cache.set(relPath, info);
  return info;
}

/**
 * Engine-side FR-7 assertion: an anchor object is emitted only when filePath
 * is contained in the workspace (`.zcode/` never passes) and `line` is a real
 * 1-based line of the file as it sits on disk right now. Anything else —
 * deleted file, line past EOF, escaping path — yields null instead of a
 * broken proof link.
 */
function ciVerifyAnchor(safeRoot, cache, filePath, line, symbol = null) {
  if (typeof filePath !== "string" || filePath === "") return null;
  if (filePath.startsWith(".zcode/") || filePath.includes("/.zcode/")) return null;
  const n = Number(line);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  const info = ciReadFileForAnchors(safeRoot, cache, filePath);
  if (!info.exists || info.lineCount < 1 || n > info.lineCount) return null;
  return {
    filePath,
    line: n,
    ref: `${filePath}:${n}`,
    symbol: typeof symbol === "string" && symbol !== "" ? symbol : null
  };
}

/** Extract a usable symbol name from a hunk's trailing context text. */
function ciSymbolFromContextText(text) {
  const words = String(text || "").match(/[A-Za-z_$][\w$]*/g) || [];
  for (const word of words) {
    if (!CI_IDENTIFIER_KEYWORDS.has(word)) return word;
  }
  return null;
}

/**
 * Pick one concrete symbol for a changed file: the hunk context symbol, then
 * a declaration seen in the hunk's added lines, then the file's first
 * export/function/class from disk. Deterministic and read-only.
 */
function ciExtractChangedSymbol(safeRoot, cache, relPath, patchFile) {
  if (patchFile) {
    for (const h of patchFile.hunks) {
      const sym = ciSymbolFromContextText(h.contextSymbol);
      if (sym) return sym;
      for (const line of h.lines) {
        if (line.type === "del") continue;
        const m = String(line.text).match(/(?:function|class|def|func|const|let|var)\s+([A-Za-z_$][\w$]*)/);
        if (m) return m[1];
      }
    }
  }
  const info = ciReadFileForAnchors(safeRoot, cache, relPath);
  if (info.content) {
    const symbols = extractFileSymbols(safeRoot, relPath);
    const candidate = symbols.exports[0] || symbols.functions[0] || symbols.classes[0];
    if (candidate) return candidate;
  }
  return null;
}

/**
 * Whole-file "add everything" hunk for untracked or git-less change entries:
 * bounded to maxLinesPerHunk with an honest truncated flag, anchored at line 1.
 */
function ciSynthesizeHunks(info, contextSymbol) {
  if (!info.exists || info.content === null || info.lineCount < 1) return [];
  const allLines = info.content.split(/\r?\n/);
  const take = Math.min(info.lineCount, CHANGE_INSPECTOR_LIMITS.maxLinesPerHunk);
  const lines = [];
  for (let i = 1; i <= take; i++) {
    lines.push({ type: "add", text: allLines[i - 1] !== undefined ? allLines[i - 1] : "", oldLine: null, newLine: i });
  }
  const symbolText = contextSymbol ? ` ${contextSymbol}` : "";
  return [
    {
      header: `@@ -0,0 +1,${info.lineCount} @@${symbolText}`,
      contextSymbol: contextSymbol || "",
      oldStart: 0,
      oldCount: 0,
      newStart: 1,
      newCount: info.lineCount,
      anchor: 1,
      lines,
      truncated: info.lineCount > take
    }
  ];
}

/**
 * Find the 1-based line of the import/require statement in `fromRel` that
 * pulls in `toRel`, so Concrete Flow import edges anchor on the actual
 * import line on disk. Returns null when the file is unreadable or no
 * relative specifier resolves to `toRel`.
 */
function ciFindImportLine(info, safeRoot, fromRel, toRel) {
  if (!info || !info.content) return null;
  const fromDir = dirname(join(safeRoot, fromRel));
  const lines = info.content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(CI_IMPORT_LINE_RE);
    if (!m) continue;
    const spec = m[1];
    if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
    const candidateRel = relative(safeRoot, resolve(fromDir, spec)).replace(/\\/g, "/");
    if (!candidateRel || candidateRel === ".." || candidateRel.startsWith("../")) continue;
    const base = candidateRel.replace(/\.(js|mjs|cjs|ts|mts|tsx|jsx)$/i, "");
    for (const suffix of CI_IMPORT_SUFFIXES) {
      if (`${candidateRel}${suffix}` === toRel || `${base}${suffix}` === toRel) return i + 1;
    }
  }
  return null;
}

/**
 * Build Concrete Flow edges between primary nodes, in priority order: real
 * import edges from the on-disk graph (anchored at the actual import line),
 * then name-matched test-verifies-source pairs, then deterministic sequence
 * edges connecting whatever the first two passes left isolated. Every edge
 * is numbered 1..N, stays between nodes present in `nodes`, and carries a
 * disk-verified anchor.
 */
function ciBuildEdges(safeRoot, cache, nodes, limits) {
  const edges = [];
  const seenPairs = new Set();
  const byPath = new Map(nodes.map((n) => [n.filePath, n]));

  const pushEdge = (fromNode, toNode, verb, kind, anchor) => {
    if (!fromNode || !toNode || fromNode.id === toNode.id) return false;
    const key = `${fromNode.id}->${toNode.id}`;
    if (seenPairs.has(key) || edges.length >= limits.maxEdges) return false;
    seenPairs.add(key);
    edges.push({
      id: `e${edges.length + 1}`,
      stepNumber: edges.length + 1,
      from: fromNode.id,
      to: toNode.id,
      verb,
      kind,
      anchor
    });
    return true;
  };

  const onDiskPaths = nodes.map((n) => n.filePath);
  if (onDiskPaths.length > 0) {
    let adjacency = null;
    try {
      adjacency = scanImportGraph(safeRoot, {
        filePaths: onDiskPaths.slice(0, limits.maxImportScanFiles),
        maxFiles: limits.maxImportScanFiles
      }).adjacency;
    } catch {
      adjacency = null;
    }
    const pairs = [];
    if (adjacency) {
      for (const [from, targets] of adjacency) {
        const fromNode = byPath.get(from);
        if (!fromNode) continue;
        for (const to of targets) {
          const toNode = byPath.get(to);
          if (!toNode) continue;
          pairs.push([fromNode, toNode]);
        }
      }
    }
    pairs.sort((a, b) =>
      a[0].filePath < b[0].filePath ? -1 :
      a[0].filePath > b[0].filePath ? 1 :
      a[1].filePath < b[1].filePath ? -1 :
      a[1].filePath > b[1].filePath ? 1 : 0
    );
    for (const [fromNode, toNode] of pairs) {
      if (edges.length >= limits.maxEdges) break;
      const info = ciReadFileForAnchors(safeRoot, cache, fromNode.filePath);
      const rawLine = ciFindImportLine(info, safeRoot, fromNode.filePath, toNode.filePath) || 1;
      const anchor = ciVerifyAnchor(safeRoot, cache, fromNode.filePath, rawLine, toNode.symbol || fromNode.symbol || null);
      if (!anchor) continue;
      if (!pushEdge(fromNode, toNode, "imports", "import", anchor)) break;
    }
  }

  const stripKey = (p) =>
    basename(p)
      .replace(/\.[^.]+$/, "")
      .replace(/\.(test|spec)$/i, "")
      .toLowerCase();
  const testNodes = nodes.filter((n) => /\.test\.|\.spec\.|[\\/](tests?|__tests__|spec)[\\/]/i.test(n.filePath));
  for (const testNode of testNodes) {
    if (edges.length >= limits.maxEdges) break;
    const key = stripKey(testNode.filePath);
    if (!key) continue;
    for (const srcNode of nodes) {
      if (srcNode === testNode) continue;
      if (stripKey(srcNode.filePath) !== key) continue;
      if (seenPairs.has(`${testNode.id}->${srcNode.id}`) || seenPairs.has(`${srcNode.id}->${testNode.id}`)) continue;
      if (edges.length >= limits.maxEdges) break;
      const info = ciReadFileForAnchors(safeRoot, cache, testNode.filePath);
      const rawLine = ciFindImportLine(info, safeRoot, testNode.filePath, srcNode.filePath) || 1;
      const anchor = ciVerifyAnchor(safeRoot, cache, testNode.filePath, rawLine, srcNode.symbol || null);
      if (!anchor) continue;
      if (!pushEdge(testNode, srcNode, "verifies", "test", anchor)) break;
    }
  }

  const connected = new Set();
  const flood = (startId) => {
    const stack = [startId];
    while (stack.length > 0) {
      const id = stack.pop();
      if (connected.has(id)) continue;
      connected.add(id);
      for (const e of edges) {
        if (e.from === id && !connected.has(e.to)) stack.push(e.to);
        if (e.to === id && !connected.has(e.from)) stack.push(e.from);
      }
    }
  };
  if (nodes.length > 0) flood(nodes[0].id);
  for (let i = 1; i < nodes.length; i++) {
    if (edges.length >= limits.maxEdges) break;
    const node = nodes[i];
    if (connected.has(node.id)) continue;
    const anchor = ciVerifyAnchor(safeRoot, cache, node.filePath, node.anchor ? node.anchor.line : 1, null);
    if (!anchor) continue;
    if (!pushEdge(nodes[i - 1], node, "updates alongside", "sequence", anchor)) break;
    flood(node.id);
  }

  return edges;
}

/** Plain-Why per-file bullet copy: concrete repo nouns, zero filler. */
function ciChangeBulletText(entry, node) {
  const counts = entry.added || entry.deleted
    ? ` (+${entry.added || 0}${entry.deleted ? ` -${entry.deleted}` : ""} lines)`
    : "";
  switch (entry.status) {
    case "added":
      return node.symbol
        ? `${entry.relPath} adds ${node.symbol}${counts}.`
        : `${entry.relPath} is new${counts}.`;
    case "untracked":
      return `${entry.relPath} is new and not committed yet${counts}.`;
    case "renamed":
      return entry.origPath
        ? `${entry.relPath} replaces ${entry.origPath}${counts}.`
        : `${entry.relPath} arrives under a new name${counts}.`;
    case "copied":
      return entry.origPath
        ? `${entry.relPath} copies from ${entry.origPath}${counts}.`
        : `${entry.relPath} is a copied file${counts}.`;
    case "local":
      return `${entry.relPath} changed most recently (${entry.lineCount || 1} lines).`;
    default:
      return node.symbol
        ? `${entry.relPath} updates ${node.symbol}${counts}.`
        : `${entry.relPath} changes${counts}.`;
  }
}

/**
 * Build the frozen changeInspector payload from prepared change entries.
 * Pure: reads only workspace files (through the anchor cache), never writes,
 * never spawns git, never touches the network.
 */
function ciBuildCore(safeRoot, cache, changeEntries, meta) {
  const limits = CHANGE_INSPECTOR_LIMITS;
  const sorted = [...changeEntries].sort((a, b) =>
    a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0
  );

  const exactFiles = [];
  const nodeCandidates = [];

  for (const entry of sorted) {
    const info = ciReadFileForAnchors(safeRoot, cache, entry.relPath);
    const existsOnDisk = info.exists;
    const isBinary = info.isBinary || Boolean(entry.patchFile && entry.patchFile.isBinary);
    const symbol = ciExtractChangedSymbol(safeRoot, cache, entry.relPath, entry.patchFile);

    const hunks = [];
    let anchor = null;
    if (existsOnDisk) {
      const rawHunks =
        entry.patchFile && entry.patchFile.hunks.length > 0
          ? entry.patchFile.hunks
          : ciSynthesizeHunks(info, symbol);
      for (const h of rawHunks) {
        const verified = ciVerifyAnchor(safeRoot, cache, entry.relPath, h.anchor, symbol);
        hunks.push({ ...h, anchor: verified });
      }
      const firstAnchored = hunks.find((h) => h.anchor !== null);
      anchor = firstAnchored ? firstAnchored.anchor : null;
      if (!anchor && info.lineCount >= 1) {
        // Binary or hunk-less on-disk file: line 1 still resolves on disk.
        anchor = ciVerifyAnchor(safeRoot, cache, entry.relPath, 1, symbol);
      }
    }

    const fileEntry = {
      filePath: entry.relPath,
      origPath: entry.origPath || null,
      nodeId: null,
      status: entry.status,
      isBinary,
      existsOnDisk,
      added: entry.added,
      deleted: entry.deleted,
      anchor,
      hunks
    };
    exactFiles.push(fileEntry);

    if (existsOnDisk && anchor !== null && nodeCandidates.length < limits.maxSidebarNodes) {
      nodeCandidates.push({ entry, symbol, fileEntry });
    }
  }

  const nodes = nodeCandidates.map((c, idx) => {
    const role = classifyFileRole(c.entry.relPath);
    const dir = dirname(c.entry.relPath);
    const node = {
      id: `n${idx + 1}`,
      index: idx + 1,
      label: basename(c.entry.relPath),
      sublabel: dir === "." ? "root" : dir,
      filePath: c.entry.relPath,
      symbol: c.symbol,
      role: role.role,
      status: c.entry.status,
      risk: role.risk,
      added: c.entry.added,
      deleted: c.entry.deleted,
      anchor: c.fileEntry.anchor
    };
    c.fileEntry.nodeId = node.id;
    return node;
  });

  const edges = ciBuildEdges(safeRoot, cache, nodes, limits);

  // --- Plain Why bullets: purpose first (commit message), then per-file
  // change bullets, then a grounded scale bullet. Concrete repo nouns only.
  const bullets = [];
  if (meta.purposeText && nodes.length > 0) {
    bullets.push({
      id: "b1",
      kind: "purpose",
      label: "Goal",
      text: meta.purposeText,
      anchor: nodes[0].anchor,
      relatedFiles: [nodes[0].filePath],
      relatedNodeIds: [nodes[0].id]
    });
  }
  for (const c of nodeCandidates.slice(0, 3)) {
    if (bullets.length >= limits.maxBullets) break;
    const node = nodes[nodeCandidates.indexOf(c)];
    bullets.push({
      id: `b${bullets.length + 1}`,
      kind: "change",
      label: node.label,
      text: ciChangeBulletText(c.entry, node),
      anchor: node.anchor,
      relatedFiles: [node.filePath],
      relatedNodeIds: [node.id]
    });
  }
  if (nodes.length > 0 && bullets.length < limits.maxBullets) {
    const primary = nodes[0];
    const addedTotal = changeEntries.reduce((sum, e) => sum + (e.added || 0), 0);
    const deletedTotal = changeEntries.reduce((sum, e) => sum + (e.deleted || 0), 0);
    bullets.push({
      id: `b${bullets.length + 1}`,
      kind: "scale",
      label: "Scale",
      text: `${changeEntries.length} files change around ${primary.filePath}; ${addedTotal} lines added, ${deletedTotal} removed.`,
      anchor: primary.anchor,
      relatedFiles: nodes.map((n) => n.filePath),
      relatedNodeIds: nodes.map((n) => n.id)
    });
  }

  const totalFilesChanged = changeEntries.length;
  const expandedNodes = sorted.map((e) => e.relPath).slice(0, limits.maxExpandedNodes);
  const overflowCount = Math.max(0, totalFilesChanged - nodes.length);

  const anchors = [];
  const seenRefs = new Set();
  const collect = (a) => {
    if (!a || seenRefs.has(a.ref)) return;
    seenRefs.add(a.ref);
    anchors.push({ filePath: a.filePath, line: a.line, ref: a.ref, symbol: a.symbol });
  };
  for (const b of bullets) collect(b.anchor);
  for (const n of nodes) collect(n.anchor);
  for (const e of edges) collect(e.anchor);
  for (const f of exactFiles) {
    collect(f.anchor);
    for (const h of f.hunks) collect(h.anchor);
  }

  return {
    schemaVersion: 1,
    mode: meta.mode,
    derivedAt: meta.checkedAt,
    aiUsed: false,
    branch: meta.branch,
    commit: meta.commit,
    badge: meta.badge,
    stats: {
      fileCount: totalFilesChanged,
      added: changeEntries.reduce((sum, e) => sum + (e.added || 0), 0),
      deleted: changeEntries.reduce((sum, e) => sum + (e.deleted || 0), 0)
    },
    freshness: meta.freshness,
    defaultSelection: {
      filePath: nodes.length > 0 ? nodes[0].filePath : null,
      nodeId: nodes.length > 0 ? nodes[0].id : null
    },
    notches: {
      plainWhy: {
        label: "Plain Why",
        headline: meta.headline,
        bullets
      },
      concreteFlow: {
        label: "Concrete Flow",
        maxSidebarNodes: limits.maxSidebarNodes,
        totalFilesChanged,
        overflowCount,
        nodes,
        edges,
        expandedNodes
      },
      exactCode: {
        label: "Exact Code",
        files: exactFiles
      }
    },
    anchors
  };
}

/**
 * Freshness frame for the payload. `mode` selects: "capture" (git modes —
 * one batch hash spawn + one rev-parse over the changed on-disk paths),
 * "empty" (git-less mtime fallback — zero git spawns, sentinel lock), and
 * "degraded" (git present but unusable — never fabricates "live").
 */
function ciFreshness(safeRoot, cache, changeEntries, { checkedAt, panelFreshness, mode }) {
  const fallbackHeadSha =
    panelFreshness && typeof panelFreshness === "object" && typeof panelFreshness.headSha === "string"
      ? panelFreshness.headSha
      : null;
  if (mode === "empty") {
    return { lock: "empty", headSha: null, files: {}, status: "live", stale: false, reason: null, checkedAt };
  }
  if (mode === "degraded") {
    return {
      lock: "empty",
      headSha: fallbackHeadSha,
      files: {},
      status: "degraded",
      stale: true,
      reason: "git-unavailable",
      checkedAt
    };
  }
  const onDiskPaths = [];
  for (const entry of changeEntries) {
    const info = ciReadFileForAnchors(safeRoot, cache, entry.relPath);
    if (info.exists && onDiskPaths.length < CHANGE_INSPECTOR_LIMITS.maxDetailedFiles) {
      onDiskPaths.push(entry.relPath);
    }
  }
  const captured = captureFreshnessLock(safeRoot, onDiskPaths);
  if (!captured) {
    return {
      lock: "empty",
      headSha: fallbackHeadSha,
      files: {},
      status: "degraded",
      stale: true,
      reason: "git-unavailable",
      checkedAt
    };
  }
  return {
    lock: captured.lock,
    headSha: captured.headSha,
    files: captured.files,
    status: "live",
    stale: false,
    reason: null,
    checkedAt
  };
}

function ciBadge(kind, label, shortHash = null, commitMessage = null) {
  return { kind, label, shortHash, commitMessage };
}

/** `.zcode/` runtime state is never a change the inspector may surface. */
function ciIsInternalPath(relPath) {
  const p = String(relPath || "").replace(/\\/g, "/");
  return p === ".zcode" || p.startsWith(".zcode/") || p.includes("/.zcode/");
}

function ciStatusFromXY(xy) {
  if (xy === "??") return "untracked";
  if (xy.includes("D")) return "deleted";
  if (xy.includes("A")) return "added";
  if (xy.includes("R")) return "renamed";
  if (xy.includes("C")) return "copied";
  return "modified";
}

function ciSortByPath(entries) {
  return [...entries].sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
}

/** Dirty working tree: tracked hunks plus synthesized hunks for untracked files. */
function ciDeriveWorkingTree(safeRoot, cache, gitStatus, { checkedAt, panelFreshness }) {
  const statusEntries = Array.isArray(gitStatus.files) ? gitStatus.files : [];
  const patch = getGitPatchHunks(safeRoot, { mode: "working-tree" });
  const patchByPath = new Map();
  for (const pf of (patch && patch.files) || []) {
    if (pf.filePath) patchByPath.set(pf.filePath, pf);
  }

  const entries = [];
  const seen = new Set();
  for (const st of statusEntries) {
    const relPath = String(st.relPath || "").replace(/\\/g, "/");
    if (!relPath || ciIsInternalPath(relPath) || seen.has(relPath)) continue;
    seen.add(relPath);
    const xyStatus = ciStatusFromXY(st.xy);
    if (xyStatus === "deleted") {
      // Deleted files never carry a disk anchor: keep them in counts only.
      entries.push({ relPath, origPath: st.origPath || null, status: "deleted", added: 0, deleted: 0, patchFile: null });
      continue;
    }
    if (xyStatus === "untracked") {
      const info = ciReadFileForAnchors(safeRoot, cache, relPath);
      entries.push({
        relPath,
        origPath: null,
        status: "untracked",
        added: info.exists && info.content !== null ? info.lineCount : 0,
        deleted: 0,
        patchFile: null
      });
      continue;
    }
    const patchFile = patchByPath.get(relPath) || null;
    entries.push({
      relPath,
      origPath: st.origPath || (patchFile ? patchFile.origPath : null) || null,
      status: patchFile && patchFile.status !== "modified" ? patchFile.status : xyStatus,
      added: patchFile ? patchFile.added : 0,
      deleted: patchFile ? patchFile.deleted : 0,
      patchFile
    });
  }
  for (const pf of (patch && patch.files) || []) {
    if (!pf.filePath || ciIsInternalPath(pf.filePath) || seen.has(pf.filePath)) continue;
    seen.add(pf.filePath);
    entries.push({
      relPath: pf.filePath,
      origPath: pf.origPath || null,
      status: pf.status,
      added: pf.added,
      deleted: pf.deleted,
      patchFile: pf
    });
  }

  const sortedFirst = ciSortByPath(entries)[0] || null;
  const headline = sortedFirst
    ? `${entries.length} files change around ${sortedFirst.relPath}.`
    : "Working tree changes are ready to commit.";
  return ciBuildCore(safeRoot, cache, entries, {
    mode: "working-tree",
    branch: gitStatus.branch || null,
    commit: null,
    badge: ciBadge("working-tree", `Working tree · ${entries.length} files`),
    freshness: ciFreshness(safeRoot, cache, entries, { checkedAt, panelFreshness, mode: "capture" }),
    checkedAt,
    headline,
    purposeText: null
  });
}

/** Clean tree: fall back to the most recent commit instead of a dead end. */
function ciDeriveHeadCommit(safeRoot, cache, commitRecord, branch, { checkedAt, panelFreshness }) {
  const patch = getGitPatchHunks(safeRoot, { mode: "commit", commitRef: commitRecord.hash });
  const entries = [];
  for (const pf of (patch && patch.files) || []) {
    if (!pf.filePath || ciIsInternalPath(pf.filePath)) continue;
    entries.push({
      relPath: pf.filePath,
      origPath: pf.origPath || null,
      status: pf.status,
      added: pf.added,
      deleted: pf.deleted,
      patchFile: pf
    });
  }
  const commit = {
    hash: commitRecord.hash,
    shortHash: String(commitRecord.hash).slice(0, 7),
    subject: commitRecord.subject,
    author: commitRecord.author,
    date: commitRecord.date
  };
  const subject = typeof commitRecord.subject === "string" ? commitRecord.subject.trim() : "";
  const sortedFirst = ciSortByPath(entries)[0] || null;
  const headline =
    subject ||
    (sortedFirst ? `${entries.length} files change around ${sortedFirst.relPath}.` : "Commit ready to inspect.");
  return ciBuildCore(safeRoot, cache, entries, {
    mode: "head-commit",
    branch,
    commit,
    badge: ciBadge("head-commit", `HEAD commit ${commit.shortHash}`, commit.shortHash, subject),
    freshness: ciFreshness(safeRoot, cache, entries, { checkedAt, panelFreshness, mode: "capture" }),
    checkedAt,
    headline,
    purposeText: subject || null
  });
}

/**
 * Git-less (or git-unusable) workspace: the most recently modified local
 * files stand in for a change set. Non-degraded runs spawn zero git
 * processes and carry the sentinel "empty" freshness lock.
 */
function ciDeriveMtime(safeRoot, cache, diskFiles, { checkedAt, degraded, panelFreshness }) {
  const stamped = [];
  for (const f of diskFiles.slice(0, 64)) {
    try {
      const s = statSync(join(safeRoot, f.relPath));
      stamped.push({ relPath: f.relPath, mtimeMs: Number.isFinite(s.mtimeMs) ? s.mtimeMs : 0 });
    } catch {
      // Skip unreadable or transiently removed stat entries.
    }
  }
  stamped.sort((a, b) => (b.mtimeMs - a.mtimeMs) || (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  const entries = stamped
    .slice(0, CHANGE_INSPECTOR_LIMITS.maxDetailedFiles)
    .map((s) => {
      const info = ciReadFileForAnchors(safeRoot, cache, s.relPath);
      return {
        relPath: s.relPath,
        origPath: null,
        status: "local",
        added: 0,
        deleted: 0,
        patchFile: null,
        lineCount: info.lineCount
      };
    });

  const sortedFirst = ciSortByPath(entries)[0] || null;
  const headline = sortedFirst
    ? `Most recent local change touches ${sortedFirst.relPath}.`
    : "Local files are ready to inspect.";
  const badgeLabel = degraded ? "Local files · git unavailable" : `Local files · ${entries.length} files`;
  return ciBuildCore(safeRoot, cache, entries, {
    mode: "mtime-fallback",
    branch: null,
    commit: null,
    badge: ciBadge("local-files", badgeLabel),
    freshness: ciFreshness(safeRoot, cache, entries, {
      checkedAt,
      panelFreshness,
      mode: degraded ? "degraded" : "empty"
    }),
    checkedAt,
    headline,
    purposeText: null
  });
}

function ciEmptyPayload(checkedAt) {
  return {
    schemaVersion: 1,
    mode: "empty",
    derivedAt: checkedAt,
    aiUsed: false,
    branch: null,
    commit: null,
    badge: ciBadge("empty", "No files yet"),
    stats: { fileCount: 0, added: 0, deleted: 0 },
    freshness: {
      lock: "empty",
      headSha: null,
      files: {},
      status: "live",
      stale: false,
      reason: null,
      checkedAt
    },
    defaultSelection: { filePath: null, nodeId: null },
    notches: {
      plainWhy: { label: "Plain Why", headline: "No project files to inspect yet.", bullets: [] },
      concreteFlow: {
        label: "Concrete Flow",
        maxSidebarNodes: CHANGE_INSPECTOR_LIMITS.maxSidebarNodes,
        totalFilesChanged: 0,
        overflowCount: 0,
        nodes: [],
        edges: [],
        expandedNodes: []
      },
      exactCode: { label: "Exact Code", files: [] }
    },
    anchors: []
  };
}

/**
 * Pure, zero-AI, read-only Live Change Inspector derivation (Story 14.1).
 *
 * Produces the frozen 3-notch payload — Plain Why (concrete bullet copy with
 * no generic filler), Concrete Flow (<= 6 primary sidebar nodes, sequential
 * edges 1..N, every node/edge anchored on disk), Exact Code (focused bounded
 * hunks, never an unanchored dump) — from live git and filesystem reads only:
 * `aiUsed: false`, zero network calls, zero model-API calls, and no reads of
 * any model key. All git invocations run behind `hasGitMarker`, so git-less
 * workspaces spawn zero git processes (mtime fallback); a `.git` workspace
 * with an unusable git binary degrades honestly (status "degraded", reason
 * "git-unavailable") instead of fabricating freshness; a clean tree falls
 * back to the most recent commit with a message/hash badge (FR-8).
 *
 * Every emitted anchor is verified against actual disk contents before it
 * leaves this function (FR-7, unconditional in every branch): contained
 * path, 1-based line within the file's real on-disk line count. Deleted and
 * binary files never produce anchors. Read-only: zero writes, and stdout/
 * stdin/cwd are never touched.
 *
 * @param {string} workspaceRoot
 * @param {{ checkedAt?: string, panelFreshness?: object }} [options]
 *   `checkedAt` pins the derivedAt/freshness timestamp (buildFullPanelState
 *   passes the panel batch timestamp); `panelFreshness` is the panel-level
 *   freshness frame whose headSha seeds degraded fallbacks (Stories 14.2-14.4
 *   bind the live/stale frame to it).
 * @returns {object} the changeInspector payload (see the frozen contract in
 *   the Story 14.1 plan).
 */
export function deriveChangeInspector(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt =
    typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const panelFreshness = opts.panelFreshness && typeof opts.panelFreshness === "object" ? opts.panelFreshness : null;
  const cache = new Map();

  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim() ? resolve(workspaceRoot) : null;
  if (!safeRoot || !existsSync(safeRoot)) {
    return ciEmptyPayload(checkedAt);
  }

  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const diskFiles = Array.isArray(structure.files) ? structure.files : [];
  if (diskFiles.length === 0) {
    return ciEmptyPayload(checkedAt);
  }

  if (!hasGitMarker(safeRoot)) {
    return ciDeriveMtime(safeRoot, cache, diskFiles, { checkedAt, degraded: false, panelFreshness });
  }

  const gitStatus = getGitStatus(safeRoot);
  if (!gitStatus) {
    return ciDeriveMtime(safeRoot, cache, diskFiles, { checkedAt, degraded: true, panelFreshness });
  }

  const shared = { checkedAt, panelFreshness };
  const statusEntries = Array.isArray(gitStatus.files) ? gitStatus.files : [];

  if (statusEntries.length === 0) {
    const timeline = buildChangeTimeline(safeRoot, { maxCommits: 1, sinceDays: 0 });
    const headCommit = (timeline.commits || [])[0] || null;
    if (!headCommit) {
      // Unborn HEAD with a clean (file-less) tree: nothing to inspect.
      return ciEmptyPayload(checkedAt);
    }
    return ciDeriveHeadCommit(safeRoot, cache, headCommit, gitStatus.branch || null, shared);
  }

  return ciDeriveWorkingTree(safeRoot, cache, gitStatus, shared);
}

// ============================================================================
// Story 15.1 — Project Study Guide derivation (AD-8, FR-10, RULE-3, C5)
// ============================================================================

/** Exact empty-state copy from ux-vibecompass-v1/EXPERIENCE.md (State Patterns). */
export const STUDY_GUIDE_EMPTY_STATE_COPY =
  "No multi-file patterns detected yet — cards appear automatically as your codebase grows.";

export const STUDY_GUIDE_LIMITS = Object.freeze({
  maxCards: 8,
  maxAnchorsPerCard: 3,
  maxScannedCodeFiles: 80,
  maxBytesPerFile: 256 * 1024,
  maxCommits: 40,
  cacheEntries: 32
});

const SG_CODE_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".mts", ".tsx", ".jsx",
  ".py", ".go", ".rs", ".java", ".rb", ".php"
]);

const SG_CONFIG_FILE_NAMES = new Set([
  "package.json", "tsconfig.json", "jsconfig.json",
  "pyproject.toml", "setup.py", "requirements.txt",
  "go.mod", "cargo.toml", "agents.md", ".mcp.json",
  "vite.config.js", "vite.config.ts", "webpack.config.js"
]);

// Bounded in-process lazy cache keyed by resolved workspace root.
const studyGuideMemoryCache = new Map();

function sgIsCodeFile(relPath) {
  const ext = extname(String(relPath || "")).toLowerCase();
  return SG_CODE_EXTENSIONS.has(ext);
}

function sgIsTestFile(relPath) {
  return /\.test\.|\.spec\.|[\\/](?:tests?|__tests__|spec)[\\/]/i.test(String(relPath || ""));
}

function sgIsConfigFile(relPath) {
  const base = basename(String(relPath || "")).toLowerCase();
  return SG_CONFIG_FILE_NAMES.has(base);
}

function sgFnv1aHex(payload) {
  let h = 0x811c9dc5;
  const text = String(payload || "");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function sgComputeWatchedSignature(safeRoot, files) {
  const entries = [];
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || typeof f.relPath !== "string" || ciIsInternalPath(f.relPath)) continue;
    let mtimeMs = 0;
    let size = Number.isFinite(f.size) ? f.size : 0;
    try {
      const s = statSync(join(safeRoot, f.relPath));
      if (s.isFile()) {
        mtimeMs = Math.trunc(s.mtimeMs || 0);
        size = s.size;
      }
    } catch {
      // keep fallback size
    }
    entries.push(`${f.relPath}\0${size}\0${mtimeMs}`);
  }
  entries.sort();
  return sgFnv1aHex(entries.join("\n"));
}

function sgExtractComments(content) {
  const lines = String(content || "").split(/\r?\n/);
  const snippets = [];
  let inBlock = false;
  let blockLines = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (inBlock) {
      if (trimmed.includes("*/")) {
        const before = trimmed.split("*/")[0].replace(/^\*\s?/, "").trim();
        if (before) blockLines.push(before);
        const joined = blockLines.join(" ").replace(/\s+/g, " ").trim();
        if (joined.length >= 12 && !/^[-=*_]{3,}$/.test(joined)) {
          snippets.push({ line: i + 1, text: joined.slice(0, 180) });
        }
        inBlock = false;
        blockLines = [];
      } else {
        const cleaned = trimmed.replace(/^\*\s?/, "").trim();
        if (cleaned && !cleaned.startsWith("@")) blockLines.push(cleaned);
      }
      continue;
    }
    if (trimmed.startsWith("/*")) {
      if (trimmed.includes("*/")) {
        const inner = trimmed.slice(2, trimmed.indexOf("*/")).replace(/^\*\s?/, "").trim();
        if (inner.length >= 12 && !/^[-=*_]{3,}$/.test(inner)) {
          snippets.push({ line: i + 1, text: inner.slice(0, 180) });
        }
      } else {
        inBlock = true;
        const first = trimmed.slice(2).replace(/^\*\s?/, "").trim();
        if (first) blockLines.push(first);
      }
      continue;
    }
    if (trimmed.startsWith("//") || trimmed.startsWith("#")) {
      const cleaned = trimmed.replace(/^\/\/+\s?|^#+\s?/, "").trim();
      if (
        cleaned.length >= 12 &&
        !/^[-=*_]{3,}$/.test(cleaned) &&
        !/^(?:eslint|prettier|ts-ignore|@ts-|type:\s)/i.test(cleaned)
      ) {
        snippets.push({ line: i + 1, text: cleaned.slice(0, 180) });
      }
    }
  }
  return { count: snippets.length, snippets: snippets.slice(0, 20) };
}

function sgBuildLineDeclarations(lines) {
  const decls = [];
  const jsDeclRe = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>)/;
  const pyDeclRe = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_][\w]*)/;
  const goDeclRe = /^func\s+(?:\([^)]+\)\s+)?([A-Za-z_][\w]*)/;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const m = trimmed.match(jsDeclRe) || trimmed.match(pyDeclRe) || trimmed.match(goDeclRe);
    if (m) {
      const name = m[1] || m[2] || m[3];
      if (name) decls.push({ line: i + 1, name });
    }
  }
  return decls;
}

function sgFindEnclosingSymbol(declarations, lineNum, fallbackSymbols = []) {
  let chosen = null;
  for (const d of declarations) {
    if (d.line <= lineNum && lineNum - d.line <= 80) {
      chosen = d;
    } else if (d.line > lineNum) {
      break;
    }
  }
  if (chosen) return chosen.name;
  return Array.isArray(fallbackSymbols) && fallbackSymbols[0] ? fallbackSymbols[0] : null;
}

function sgFindMatchingLines(fileRecord, patternRe, maxMatches = 3) {
  const matches = [];
  const lines = fileRecord.lines;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*") || trimmed.startsWith("#")) {
      continue;
    }
    if (patternRe.test(raw)) {
      const lineNum = i + 1;
      const symbol = sgFindEnclosingSymbol(fileRecord.declarations, lineNum, fileRecord.symbols.exports);
      matches.push({ line: lineNum, symbol });
      if (matches.length >= maxMatches) break;
    }
  }
  return matches;
}

function sgFindDeclarationLine(fileRecord, nameRe) {
  for (const d of fileRecord.declarations) {
    if (nameRe.test(d.name)) {
      return { line: d.line, symbol: d.name };
    }
  }
  return null;
}

function sgCollectAnchors(safeRoot, fileCache, candidates, maxAnchors = STUDY_GUIDE_LIMITS.maxAnchorsPerCard) {
  const anchors = [];
  const seenRefs = new Set();
  for (const cand of candidates) {
    if (anchors.length >= maxAnchors) break;
    if (!cand || !cand.filePath || !cand.line) continue;
    const verified = ciVerifyAnchor(safeRoot, fileCache, cand.filePath, cand.line, cand.symbol || null);
    if (!verified || seenRefs.has(verified.ref)) continue;
    seenRefs.add(verified.ref);
    anchors.push(verified);
  }
  return anchors;
}

function sgAnchorFromDeclarationOrPattern(fileRecord, declNameRe, fallbackLineRe) {
  const out = [];
  const decl = declNameRe ? sgFindDeclarationLine(fileRecord, declNameRe) : null;
  if (decl) out.push({ filePath: fileRecord.relPath, line: decl.line, symbol: decl.symbol });
  if (fallbackLineRe) {
    const hits = sgFindMatchingLines(fileRecord, fallbackLineRe, 2);
    for (const h of hits) {
      out.push({ filePath: fileRecord.relPath, line: h.line, symbol: h.symbol });
    }
  }
  return out;
}

function sgSortByHotspot(files, hotspotMap) {
  return [...files].sort((a, b) => {
    if (a.isTest !== b.isTest) return a.isTest ? 1 : -1;
    const ha = hotspotMap.get(a.relPath)?.commitCount || 0;
    const hb = hotspotMap.get(b.relPath)?.commitCount || 0;
    if (hb !== ha) return hb - ha;
    return a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0;
  });
}

function sgSignalSourcesForFiles(filePaths, ctx) {
  const sources = new Set(["live-code"]);
  if (ctx.staticSignals.fileCount > 0) sources.add("static");
  if (ctx.gitHistory.hasGit && filePaths.some((p) => ctx.hotspotMap.has(p))) {
    sources.add("git-history");
  }
  return [...sources];
}

function sgHotspotBonus(filePaths, ctx) {
  let maxCommits = 0;
  for (const p of filePaths) {
    const c = ctx.hotspotMap.get(p)?.commitCount || 0;
    if (c > maxCommits) maxCommits = c;
  }
  return Math.min(20, maxCommits * 4);
}

const STUDY_GUIDE_DETECTORS = [
  {
    id: "concept-retry-backoff",
    slug: "retry-backoff",
    title: "Retry with Backoff",
    category: "Reliability",
    summary: "Retries transient failures with a growing delay between attempts instead of failing on the first error.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasRetryTerm = /\b(retry|retries|backoff|maxAttempts|attempt|retryDelaysMs)\b/i.test(rec.content);
        const hasLoop = /\b(for|while)\s*\(/.test(rec.content) || /\bretry\w*\s*\(/.test(rec.content);
        const hasDelay = /\b(sleep|sleepFn|sleepSync\w*|setTimeout|delay|wait|Math\.min|Math\.pow)\b|\*\*\s*\w+/i.test(rec.content);
        return hasRetryTerm && (hasLoop || hasDelay);
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = [
        ...sgAnchorFromDeclarationOrPattern(
          primary,
          /retry|backoff|delay/i,
          /\b(retry|backoff|maxAttempts|sleep|setTimeout|Math\.min|Math\.pow|retryDelaysMs)\b/i
        )
      ];
      const importers = [...(ctx.importGraph.reverseEdges.get(primary.relPath) || [])]
        .filter((p) => !p.startsWith("node_modules:") && ctx.recordByPath.has(p))
        .sort();
      for (const impPath of importers) {
        const impRec = ctx.recordByPath.get(impPath);
        const line = ciFindImportLine(impRec.info, ctx.safeRoot, impPath, primary.relPath);
        if (line) candidates.push({ filePath: impPath, line, symbol: impRec.symbols.exports[0] || null });
      }
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set([primary.relPath, ...matching.slice(1, 3).map((r) => r.relPath), ...importers.slice(0, 2)])];
      const leadSym = symbols[0] || basename(primary.relPath);
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Implemented via ${leadSym} in ${primary.relPath}${relatedFiles.length > 1 ? ` and called by ${relatedFiles[1]}` : ""}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 95 + sgHotspotBonus(relatedFiles, ctx) + Math.min(10, importers.length * 4)
      };
    }
  },
  {
    id: "concept-atomic-file-rename",
    slug: "atomic-file-rename",
    title: "Atomic File Rename",
    category: "Data & State",
    summary: "Writes updates to a temporary sibling file first, then renames it into place so crashes never leave partial files.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasRename = /\b(renameSync|fs\.rename|promises\.rename|os\.replace|os\.rename)\b|\brename\s*\(/i.test(rec.content);
        const hasTempWrite = /(?:\.tmp\b|tempPath|tmpPath|sibling|mkdtemp)/i.test(rec.content) &&
          /\b(writeFileSync|writeFile|writeText|write)\b/i.test(rec.content);
        return hasRename && hasTempWrite;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = [
        ...sgAnchorFromDeclarationOrPattern(
          primary,
          /atomic|write|save|rename/i,
          /\b(renameSync|fs\.rename|os\.replace|os\.rename)\b|\brename\s*\(/i
        ),
        ...sgFindMatchingLines(primary, /\b(writeFileSync|writeFile)\b/i, 1).map((h) => ({
          filePath: primary.relPath,
          line: h.line,
          symbol: h.symbol
        }))
      ];
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      const leadSym = symbols[0] || basename(primary.relPath);
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Handled by ${leadSym} in ${primary.relPath} using a temporary sibling file swap.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 94 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-idempotency-lock",
    slug: "idempotency-lock",
    title: "Idempotency & Lock Guard",
    category: "Reliability",
    summary: "Checks or claims a unique key before running work so duplicate calls cannot repeat the same action.",
    detect(ctx) {
      const pattern = /\b(idempoten\w*|acquireLock|releaseLock|claimJob|workerLock|idempotencyKey)\b/i;
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        return sgFindMatchingLines(rec, pattern, 1).length > 0;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /idempoten|lock|claim/i,
        pattern
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Guarded by ${symbols[0] || basename(primary.relPath)} in ${primary.relPath}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 90 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-path-containment",
    slug: "path-containment",
    title: "Workspace Path Containment",
    category: "Safety",
    summary: "Resolves every file path against the project root before disk access so escaping paths are blocked.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasGuard = /\b(resolveWorkspacePath|isEscaping\w*|realpathSync|isAbsolute)\b/.test(rec.content);
        const hasCheck = /\brelative\s*\(|\.\.|startsWith\s*\(["']\.\./.test(rec.content);
        return hasGuard && hasCheck;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /resolveWorkspace|isEscaping|contain|safePath/i,
        /\b(resolveWorkspacePath|isEscaping\w*|realpathSync)\b/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Enforced by ${symbols[0] || basename(primary.relPath)} in ${primary.relPath}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 86 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-safe-subprocess",
    slug: "safe-subprocess",
    title: "Shell-Free Command Execution",
    category: "Safety",
    summary: "Runs external tools with fixed argument arrays instead of a shell string, blocking command injection.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasSpawn = /\b(spawnSync|execFileSync|execFile|spawn)\s*\(/.test(rec.content);
        const avoidsShell = /\bwindowsHide\b|\bargs\b|\[\s*["'-]/.test(rec.content) && !/shell\s*:\s*true/.test(rec.content);
        return hasSpawn && avoidsShell;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /runGit|spawn|exec/i,
        /\b(spawnSync|execFileSync|execFile|spawn)\s*\(/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Wrapped by ${symbols[0] || basename(primary.relPath)} in ${primary.relPath}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 82 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-bounded-cache",
    slug: "bounded-cache",
    title: "Bounded Lookup Cache",
    category: "Performance",
    summary: "Stores recent lookup results in a capped in-memory map so repeated checks skip redundant disk work.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasMap = /\bnew\s+Map\s*\(/.test(rec.content);
        const hasBounds = /\b\w*[Cc]ache\b/.test(rec.content) && /(\.size\s*>|\.clear\s*\(|max\w*)/.test(rec.content);
        return hasMap && hasBounds;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /cache/i,
        /\b\w*[Cc]ache\w*\b\s*=\s*new\s+Map|\bcache\.(?:get|set|clear)\b/i
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Cached in ${primary.relPath}${symbols[0] ? ` inside ${symbols[0]}` : ""}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 76 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-timeout-fallback",
    slug: "timeout-fallback",
    title: "Timeout & Offline Fallback",
    category: "Reliability",
    summary: "Caps external requests with a strict deadline and falls back cleanly to local logic when they fail.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasTimeout = /\b(AbortSignal\.timeout|AbortController|timeoutMs)\b/.test(rec.content);
        const hasCatch = /\bcatch\b/.test(rec.content);
        return hasTimeout && hasCatch;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /try|fetch|timeout|fallback/i,
        /\b(AbortSignal\.timeout|AbortController)\b/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Enforced by ${symbols[0] || basename(primary.relPath)} in ${primary.relPath}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 78 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-html-escaping",
    slug: "html-escaping",
    title: "Output Escaping (XSS Guard)",
    category: "Safety",
    summary: "Escapes special characters before inserting text into HTML or scripts so user data cannot run as code.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        return /\bescapeHtml\b/.test(rec.content) && /&amp;|&lt;|&gt;/.test(rec.content);
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /escapeHtml/i,
        /&amp;|&lt;|\\u003c/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Applied by ${symbols[0] || "escapeHtml"} in ${primary.relPath}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 74 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-throw-free-boundary",
    slug: "throw-free-boundary",
    title: "Throw-Free Error Boundary",
    category: "Reliability",
    summary: "Catches file read and parse errors at module boundaries and returns a safe empty shape instead of crashing.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        const hasTryCatch = /\btry\s*\{[\s\S]{1,800}\}\s*catch\b/.test(rec.content);
        const hasDiskOrParse = /\b(readFileSync|JSON\.parse|statSync|readdirSync)\b/.test(rec.content);
        const hasSafeReturn = /return\s+(?:\{\s*(?:exists\s*:\s*false|ok\s*:\s*false|files\s*:\s*\[\])|null\b|\[\])/.test(rec.content);
        return hasTryCatch && hasDiskOrParse && hasSafeReturn;
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /read|load|parse|extract|scan/i,
        /return\s+(?:\{\s*(?:exists\s*:\s*false|ok\s*:\s*false|files\s*:\s*\[\])|null\b|\[\])/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Implemented in ${primary.relPath}${symbols[0] ? ` (${symbols[0]})` : ""}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 72 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-message-bridge",
    slug: "message-bridge",
    title: "JSON-RPC Message Bridge",
    category: "Architecture",
    summary: "Exchanges structured JSON messages across process boundaries while keeping logs out of data streams.",
    detect(ctx) {
      const matching = sgSortByHotspot(ctx.codeRecords, ctx.hotspotMap).filter((rec) => {
        if (rec.isTest) return false;
        return /\bjsonrpc\b/.test(rec.content) && /\b(createInterface|postMessage|handleToolCall)\b/.test(rec.content);
      });
      if (matching.length === 0) return null;

      const primary = matching[0];
      const candidates = sgAnchorFromDeclarationOrPattern(
        primary,
        /handle|send|dispatch|bridge|message/i,
        /\bjsonrpc\b/
      );
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set(matching.slice(0, 3).map((r) => r.relPath))];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Wired in ${primary.relPath}${symbols[0] ? ` around ${symbols[0]}` : ""}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 70 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-shared-module-hub",
    slug: "shared-module-hub",
    title: "Shared Module Hub",
    category: "Architecture",
    summary: "Keeps shared helpers in one central module imported across multiple files so updates stay consistent.",
    detect(ctx) {
      const candidatesHubs = [];
      for (const [targetPath, importersSet] of ctx.importGraph.reverseEdges.entries()) {
        if (targetPath.startsWith("node_modules:")) continue;
        const targetRec = ctx.recordByPath.get(targetPath);
        if (!targetRec || targetRec.isTest) continue;
        const importers = [...importersSet].filter((p) => ctx.recordByPath.has(p)).sort();
        if (importers.length >= 2 || (importers.length >= 1 && ctx.nonTestCodeCount >= 2 && targetRec.symbols.exports.length >= 1)) {
          candidatesHubs.push({ targetRec, importers });
        }
      }
      if (candidatesHubs.length === 0) return null;
      candidatesHubs.sort((a, b) => {
        if (b.importers.length !== a.importers.length) return b.importers.length - a.importers.length;
        return a.targetRec.relPath < b.targetRec.relPath ? -1 : 1;
      });
      const top = candidatesHubs[0];
      // Require either >=2 importers or at least 1 importer when few specific cards matched
      const candidates = [];
      if (top.targetRec.declarations.length > 0) {
        const expName = top.targetRec.symbols.exports[0];
        const decl = expName
          ? top.targetRec.declarations.find((d) => d.name === expName) || top.targetRec.declarations[0]
          : top.targetRec.declarations[0];
        candidates.push({ filePath: top.targetRec.relPath, line: decl.line, symbol: decl.name });
      } else {
        candidates.push({ filePath: top.targetRec.relPath, line: 1, symbol: top.targetRec.symbols.exports[0] || null });
      }
      for (const impPath of top.importers.slice(0, 2)) {
        const impRec = ctx.recordByPath.get(impPath);
        const line = ciFindImportLine(impRec.info, ctx.safeRoot, impPath, top.targetRec.relPath);
        if (line) candidates.push({ filePath: impPath, line, symbol: impRec.symbols.exports[0] || null });
      }
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [top.targetRec.relPath, ...top.importers.slice(0, 2)];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `${top.targetRec.relPath} exports shared helpers imported by ${top.importers.length} file(s).`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: (top.importers.length >= 2 ? 68 : 48) + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  },
  {
    id: "concept-automated-tests",
    slug: "automated-tests",
    title: "Automated Test Verification",
    category: "Testing",
    summary: "Exercises core modules with automated assertions so behavior changes stay verified after every edit.",
    detect(ctx) {
      const testRecs = sgSortByHotspot(
        ctx.codeRecords.filter((r) => r.isTest && /\b(assert|expect|describe|it|test)\b/.test(r.content)),
        ctx.hotspotMap
      );
      if (testRecs.length === 0 || ctx.nonTestCodeCount === 0) return null;

      const primary = testRecs[0];
      const candidates = [];
      const testLines = sgFindMatchingLines(primary, /\b(?:describe|it|test)\s*\(/, 2);
      for (const h of testLines) {
        candidates.push({ filePath: primary.relPath, line: h.line, symbol: h.symbol });
      }
      if (candidates.length === 0) {
        candidates.push({ filePath: primary.relPath, line: 1, symbol: null });
      }
      const importedTargets = [...(ctx.importGraph.adjacency.get(primary.relPath) || [])]
        .filter((p) => !p.startsWith("node_modules:") && ctx.recordByPath.has(p));
      if (importedTargets[0]) {
        const targetRec = ctx.recordByPath.get(importedTargets[0]);
        if (targetRec.declarations[0]) {
          candidates.push({
            filePath: targetRec.relPath,
            line: targetRec.declarations[0].line,
            symbol: targetRec.declarations[0].name
          });
        }
      }
      const anchors = sgCollectAnchors(ctx.safeRoot, ctx.fileCache, candidates);
      if (anchors.length === 0) return null;

      const symbols = anchors.map((a) => a.symbol).filter(Boolean);
      const relatedFiles = [...new Set([primary.relPath, ...importedTargets.slice(0, 2)])];
      return {
        anchors,
        symbols: [...new Set(symbols)],
        relatedFiles,
        inThisRepo: `Verified in ${primary.relPath}${importedTargets[0] ? ` targeting ${importedTargets[0]}` : ""}.`,
        signalSources: sgSignalSourcesForFiles(relatedFiles, ctx),
        score: 52 + sgHotspotBonus(relatedFiles, ctx)
      };
    }
  }
];

function sgBuildEmptyPayload({
  checkedAt,
  projectType,
  staticSignals,
  gitHistory,
  liveCode,
  freshness
}) {
  return {
    schemaVersion: 1,
    derivedAt: checkedAt,
    aiUsed: false,
    isEmpty: true,
    emptyMessage: STUDY_GUIDE_EMPTY_STATE_COPY,
    projectType,
    sources: {
      staticSignals,
      gitHistory,
      liveCode
    },
    cards: [],
    anchors: [],
    freshness,
    cacheHit: false,
    refreshed: true
  };
}

function sgCheckCacheFreshness(safeRoot, cachedGuide, allDiskFiles, checkedAt) {
  if (!cachedGuide || typeof cachedGuide !== "object" || !Array.isArray(cachedGuide.cards)) {
    return { fresh: false };
  }
  const f = cachedGuide.freshness;
  if (!f || typeof f !== "object" || typeof f.watchedSignature !== "string") {
    return { fresh: false };
  }

  const currentSignature = sgComputeWatchedSignature(safeRoot, allDiskFiles);
  if (currentSignature !== f.watchedSignature) {
    return { fresh: false };
  }

  if (hasGitMarker(safeRoot)) {
    const assessed = assessFreshnessLocks(safeRoot, [f], { checkedAt });
    const res = assessed?.results?.[0];
    if (!res || res.status === "degraded" || res.stale || res.headChanged) {
      return { fresh: false };
    }
    return {
      fresh: true,
      freshness: {
        ...f,
        status: "live",
        stale: false,
        reason: null,
        checkedAt
      }
    };
  }

  return {
    fresh: true,
    freshness: {
      ...f,
      status: "live",
      stale: false,
      reason: null,
      checkedAt
    }
  };
}

/**
 * Derive the auto-maintained Project Study Guide (Story 15.1, FR-10, RULE-3, C5).
 *
 * Purely deterministic (git + filesystem only, zero network calls, zero AI keys)
 * across AD-8's three automated sources:
 * 1. Static repo signals (`deriveRepoStructure`, `classifyProjectType`, config files)
 * 2. Git history signals (`buildChangeTimeline` hotspots behind `hasGitMarker`)
 * 3. Live code signals (`extractFileSymbols`, `scanImportGraph`, comment extraction)
 *
 * Every emitted concept card names one real technique used in THIS repo,
 * uses plain active copy (C3 rules), and carries 1–3 `file:line` anchors verified
 * to resolve on disk at derivation time. Refresh is lazy via the Epic 9 freshness
 * lock + workspace file signature (re-derives only on miss, `forceRefresh`, or
 * detected disk/HEAD change — never invoked per turn).
 *
 * @param {string} workspaceRoot
 * @param {{ checkedAt?: string, panelFreshness?: object, cachedGuide?: object, forceRefresh?: boolean, usePersistedCache?: boolean, persist?: boolean }} [options]
 * @returns {object}
 */
export function deriveStudyGuide(workspaceRoot, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt =
    typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim() ? resolve(workspaceRoot) : null;
  const emptyType = { language: "unknown", framework: "none", buildTool: "none", packageManager: "none" };

  if (!safeRoot || !existsSync(safeRoot)) {
    return sgBuildEmptyPayload({
      checkedAt,
      projectType: emptyType,
      staticSignals: { fileCount: 0, codeFileCount: 0, testFileCount: 0, configFiles: [], projectType: emptyType },
      gitHistory: { hasGit: false, gitUnavailable: false, commitCount: 0, hotspots: [] },
      liveCode: { scannedFiles: 0, symbolCount: 0, importEdgeCount: 0, commentCount: 0 },
      freshness: {
        lock: "empty",
        headSha: null,
        files: {},
        status: "live",
        stale: false,
        reason: null,
        checkedAt,
        watchedSignature: sgFnv1aHex("")
      }
    });
  }

  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const allDiskFiles = (Array.isArray(structure.files) ? structure.files : []).filter(
    (f) => f && typeof f.relPath === "string" && !ciIsInternalPath(f.relPath)
  );

  // Lazy cache lookup: caller-provided -> in-process cache -> existing persisted state (read-only).
  let candidateCache = opts.cachedGuide || studyGuideMemoryCache.get(safeRoot) || null;
  if (!candidateCache && opts.usePersistedCache !== false) {
    const statePath = getStateFilePath(safeRoot);
    if (existsSync(statePath)) {
      const persisted = loadPersistedState(safeRoot);
      if (persisted?.studyGuide) candidateCache = persisted.studyGuide;
    }
  }

  if (opts.forceRefresh !== true && candidateCache) {
    const freshnessCheck = sgCheckCacheFreshness(safeRoot, candidateCache, allDiskFiles, checkedAt);
    if (freshnessCheck.fresh) {
      const hitResult = {
        ...candidateCache,
        freshness: freshnessCheck.freshness,
        cacheHit: true,
        refreshed: false
      };
      studyGuideMemoryCache.set(safeRoot, hitResult);
      return hitResult;
    }
  }

  // Full 3-source derivation (AD-8)
  const fileCache = new Map();
  const projectType = classifyProjectType(safeRoot);
  const configFiles = allDiskFiles.filter((f) => sgIsConfigFile(f.relPath)).map((f) => f.relPath);
  const codeFiles = allDiskFiles
    .filter((f) => sgIsCodeFile(f.relPath))
    .slice(0, STUDY_GUIDE_LIMITS.maxScannedCodeFiles);
  const testFileCount = codeFiles.filter((f) => sgIsTestFile(f.relPath)).length;
  const nonTestCodeCount = codeFiles.length - testFileCount;

  const staticSignals = {
    fileCount: allDiskFiles.length,
    codeFileCount: codeFiles.length,
    testFileCount,
    configFiles,
    projectType
  };

  // Source 2: Git history signals (guarded behind hasGitMarker so git-less repos spawn 0 git processes)
  const hasGit = hasGitMarker(safeRoot);
  let gitUnavailable = false;
  let commitCount = 0;
  let hotspots = [];
  const hotspotMap = new Map();

  if (hasGit) {
    const gitStatus = getGitStatus(safeRoot);
    if (!gitStatus) {
      gitUnavailable = true;
    } else {
      const timeline = buildChangeTimeline(safeRoot, { maxCommits: STUDY_GUIDE_LIMITS.maxCommits, sinceDays: 0 });
      const commits = Array.isArray(timeline?.commits) ? timeline.commits : [];
      const fileTimeline = Array.isArray(timeline?.fileTimeline) ? timeline.fileTimeline : [];
      commitCount = commits.length;
      const sortedTimeline = [...fileTimeline]
        .filter((e) => e && typeof e.relPath === "string" && !ciIsInternalPath(e.relPath))
        .sort((a, b) => (b.commitCount - a.commitCount) || (a.relPath < b.relPath ? -1 : 1));
      hotspots = sortedTimeline.slice(0, 10).map((e) => ({
        filePath: e.relPath,
        commitCount: e.commitCount,
        lastTouched: e.lastTouched || null
      }));
      for (const e of sortedTimeline) {
        hotspotMap.set(e.relPath, e);
      }
    }
  }

  const gitHistory = {
    hasGit,
    gitUnavailable,
    commitCount,
    hotspots
  };

  // Source 3: Live code signals (symbols, import graph, comments)
  const codeFilePaths = codeFiles.map((f) => f.relPath);
  const importGraph = codeFilePaths.length > 0
    ? scanImportGraph(safeRoot, { filePaths: codeFilePaths, maxFiles: STUDY_GUIDE_LIMITS.maxScannedCodeFiles })
    : { adjacency: new Map(), reverseEdges: new Map() };

  const codeRecords = [];
  const recordByPath = new Map();
  let symbolCount = 0;
  let commentCount = 0;

  for (const relPath of codeFilePaths) {
    const info = ciReadFileForAnchors(safeRoot, fileCache, relPath);
    if (!info.exists || info.content === null) continue;
    const symbols = extractFileSymbols(safeRoot, relPath);
    const lines = info.content.split(/\r?\n/);
    const declarations = sgBuildLineDeclarations(lines);
    const comments = sgExtractComments(info.content);
    symbolCount +=
      symbols.exports.length +
      symbols.functions.length +
      symbols.classes.length;
    commentCount += comments.count;

    const record = {
      relPath,
      isTest: sgIsTestFile(relPath),
      info,
      content: info.content,
      lines,
      symbols,
      declarations,
      comments
    };
    codeRecords.push(record);
    recordByPath.set(relPath, record);
  }

  let importEdgeCount = 0;
  for (const targets of importGraph.adjacency.values()) {
    importEdgeCount += targets.size;
  }

  const liveCode = {
    scannedFiles: codeRecords.length,
    symbolCount,
    importEdgeCount,
    commentCount
  };

  // Compute Epic 9 freshness lock over watched code + config files
  const watchedRelPaths = [...new Set([...codeFilePaths, ...configFiles])].slice(0, STUDY_GUIDE_LIMITS.maxScannedCodeFiles);
  const watchedSignature = sgComputeWatchedSignature(safeRoot, allDiskFiles);
  let freshness;
  if (hasGit) {
    const captured = captureFreshnessLock(safeRoot, watchedRelPaths);
    if (captured) {
      freshness = {
        ...captured,
        status: "live",
        stale: false,
        reason: null,
        checkedAt,
        watchedSignature
      };
    } else {
      freshness = {
        lock: "empty",
        headSha: opts.panelFreshness?.headSha || null,
        files: {},
        lockedAt: checkedAt,
        status: "degraded",
        stale: true,
        reason: "git-unavailable",
        checkedAt,
        watchedSignature
      };
    }
  } else {
    freshness = {
      lock: "empty",
      headSha: null,
      files: {},
      lockedAt: checkedAt,
      status: "live",
      stale: false,
      reason: null,
      checkedAt,
      watchedSignature
    };
  }

  // Synthesize concept cards from the 3 AD-8 sources
  const ctx = {
    safeRoot,
    fileCache,
    staticSignals,
    gitHistory,
    hotspotMap,
    importGraph,
    codeRecords,
    recordByPath,
    nonTestCodeCount
  };

  const detectedCards = [];
  if (codeRecords.length > 0) {
    for (const detector of STUDY_GUIDE_DETECTORS) {
      const match = detector.detect(ctx);
      if (!match || !Array.isArray(match.anchors) || match.anchors.length === 0) continue;
      detectedCards.push({
        id: detector.id,
        slug: detector.slug,
        title: detector.title,
        category: detector.category,
        summary: detector.summary,
        inThisRepo: match.inThisRepo,
        symbols: match.symbols,
        anchors: match.anchors.slice(0, STUDY_GUIDE_LIMITS.maxAnchorsPerCard),
        relatedFiles: match.relatedFiles,
        signalSources: match.signalSources,
        score: match.score
      });
    }
  }

  detectedCards.sort((a, b) => (b.score - a.score) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const cards = detectedCards.slice(0, STUDY_GUIDE_LIMITS.maxCards);

  const flatAnchors = [];
  const seenAnchorRefs = new Set();
  for (const card of cards) {
    for (const a of card.anchors) {
      if (!seenAnchorRefs.has(a.ref)) {
        seenAnchorRefs.add(a.ref);
        flatAnchors.push(a);
      }
    }
  }

  const isEmpty = cards.length === 0;
  const result = {
    schemaVersion: 1,
    derivedAt: checkedAt,
    aiUsed: false,
    isEmpty,
    emptyMessage: isEmpty ? STUDY_GUIDE_EMPTY_STATE_COPY : null,
    projectType,
    sources: {
      staticSignals,
      gitHistory,
      liveCode
    },
    cards,
    anchors: flatAnchors,
    freshness,
    cacheHit: false,
    refreshed: true
  };

  if (studyGuideMemoryCache.size >= STUDY_GUIDE_LIMITS.cacheEntries) {
    const oldestKey = studyGuideMemoryCache.keys().next().value;
    if (oldestKey !== undefined) studyGuideMemoryCache.delete(oldestKey);
  }
  studyGuideMemoryCache.set(safeRoot, result);

  if (opts.persist === true) {
    savePersistedState(safeRoot, {
      studyGuide: {
        ...result,
        cacheHit: false,
        refreshed: false
      }
    });
  }

  return result;
}

export function toggleMutedStudyConcept(workspaceRoot, conceptId, muted) {
  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim()
    ? resolve(workspaceRoot)
    : process.cwd();
  const id = typeof conceptId === "string" ? conceptId.trim().slice(0, 128) : "";
  if (!id) {
    const existingState = loadPersistedState(safeRoot);
    return {
      ok: false,
      changed: false,
      conceptId: "",
      muted: false,
      mutedStudyConcepts: normalizeMutedStudyConcepts(existingState.mutedStudyConcepts)
    };
  }
  const current = loadPersistedState(safeRoot);
  const existing = normalizeMutedStudyConcepts(current.mutedStudyConcepts);
  const wasMuted = existing.includes(id);
  const nextMuted = typeof muted === "boolean" ? muted : !wasMuted;
  const nextList = nextMuted
    ? [id, ...existing.filter((item) => item !== id)]
    : existing.filter((item) => item !== id);
  const saved = savePersistedState(safeRoot, {
    mutedStudyConcepts: nextList
  });
  return {
    ok: true,
    changed: nextMuted !== wasMuted,
    conceptId: id,
    muted: nextMuted,
    mutedStudyConcepts: saved.mutedStudyConcepts
  };
}

// ============================================================================
// Story 15.2 — Bounded ~20s Curator Stories with Offline Fallback (FR-11, SM-4)
// ============================================================================

export const CURATOR_STORY_LIMITS = Object.freeze({
  maxSentencesPerBeat: 2,
  maxWordsPerSentence: 22,
  maxTotalWords: 66,      // ~20s at 3.0–3.3 words/sec (SM-4)
  maxReadSeconds: 22,
  maxAnchorsPerBeat: 3,
  maxNeighbors: 4,
  aiTimeoutMs: 3500
});

const CS_C3_BANNED_PATTERNS = [
  /\bste[-\s]?80\b/i,
  /\b(?:asd-)?ste[-\s]?100\b/i,
  /\brungs?\b/i,
  /\bdecoder\b/i,
  /\bdebrief\b/i,
  /\bflowdiff\b/i,
  /\beli5\b/i,
  /\bdiffs?\b/i,
  /\bvibe[-\s]?mentor\b/i,
  /\bvisual[-\s]?mapper\b/i,
  /\bindie[-\s]?founder\b/i,
  /\bvarious\s+(?:changes|updates|improvements|fixes)\b/i,
  /\bplaceholder\b/i,
  /\bas\s+discussed\s+(?:in\s+chat|earlier)\b/i
];

function csEscapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function csSplitSentences(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function csCountWords(text) {
  const s = String(text || "").trim();
  if (!s) return 0;
  return s.split(/\s+/).filter(Boolean).length;
}

function csEnsureSentenceEnding(sentence) {
  const s = String(sentence || "").trim().replace(/[,;:\-]+$/, "").trim();
  if (!s) return "";
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

function csCapSentenceWords(sentence, maxWords = CURATOR_STORY_LIMITS.maxWordsPerSentence) {
  const cleaned = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return csEnsureSentenceEnding(cleaned);
  return csEnsureSentenceEnding(words.slice(0, maxWords).join(" "));
}

function csEnforceBeatBounds(rawText, maxSentences = CURATOR_STORY_LIMITS.maxSentencesPerBeat, maxWords = CURATOR_STORY_LIMITS.maxWordsPerSentence) {
  const rawSentences = csSplitSentences(rawText);
  const bounded = [];
  for (const s of rawSentences) {
    if (bounded.length >= maxSentences) break;
    const capped = csCapSentenceWords(s, maxWords);
    if (capped) bounded.push(capped);
  }
  return {
    text: bounded.join(" "),
    sentences: bounded
  };
}

function csHasC3Violation(text, identifierTokens = []) {
  let scrubbed = String(text || "");
  const sortedTokens = [...new Set(identifierTokens.map((t) => String(t || "").trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  for (const tok of sortedTokens) {
    scrubbed = scrubbed.split(tok).join(" ");
  }
  return CS_C3_BANNED_PATTERNS.some((rx) => rx.test(scrubbed));
}

function csSanitizeSnippet(text, maxWords = 12) {
  let s = String(text || "")
    .replace(/[`*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  // Take first clause before sentence terminator so it never splits unexpectedly
  const firstPeriod = s.search(/[.!?](?:\s|$)/);
  if (firstPeriod > 0) s = s.slice(0, firstPeriod).trim();
  // Strip any C3 banned copy terms from extracted comments or commit subjects
  for (const rx of CS_C3_BANNED_PATTERNS) {
    const globalRx = new RegExp(rx.source, rx.flags.includes("g") ? rx.flags : `${rx.flags}g`);
    s = s.replace(globalRx, "").replace(/\s{2,}/g, " ").trim();
  }
  s = s.replace(/^[:;\-,\s]+|[:;\-,\s]+$/g, "").trim();
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length > maxWords) s = words.slice(0, maxWords).join(" ");
  return s;
}

function csParseAnchorRef(rawRef) {
  if (typeof rawRef !== "string") return { filePath: "", line: null };
  const trimmed = rawRef.trim();
  if (!trimmed) return { filePath: "", line: null };
  const m = trimmed.match(/^(.+):(\d+)$/);
  if (m && m[1]) {
    const lineNum = Number(m[2]);
    return {
      filePath: m[1].trim(),
      line: Number.isSafeInteger(lineNum) && lineNum >= 1 ? lineNum : null
    };
  }
  return { filePath: trimmed, line: null };
}

function csNormalizeRawTarget(rawTarget) {
  if (typeof rawTarget === "string") {
    const trimmed = rawTarget.trim();
    if (!trimmed) return { valid: false, reason: "invalid-target" };
    const parsed = csParseAnchorRef(trimmed);
    return {
      valid: true,
      kind: "file",
      rawFilePath: parsed.filePath,
      line: parsed.line,
      symbol: null,
      commitHash: null,
      subject: null,
      id: null
    };
  }
  if (!rawTarget || typeof rawTarget !== "object" || Array.isArray(rawTarget)) {
    return { valid: false, reason: "invalid-target" };
  }
  const rawAnchor = typeof rawTarget.anchorRef === "string" ? csParseAnchorRef(rawTarget.anchorRef) : { filePath: "", line: null };
  const rawPathField =
    typeof rawTarget.filePath === "string" && rawTarget.filePath.trim()
      ? rawTarget.filePath.trim()
      : typeof rawTarget.path === "string" && rawTarget.path.trim()
      ? rawTarget.path.trim()
      : typeof rawTarget.file === "string" && rawTarget.file.trim()
      ? rawTarget.file.trim()
      : rawAnchor.filePath;
  const parsedPath = rawPathField ? csParseAnchorRef(rawPathField) : { filePath: "", line: null };
  const rawSymbol = typeof rawTarget.symbol === "string" && rawTarget.symbol.trim() ? rawTarget.symbol.trim() : null;
  const rawCommit = typeof rawTarget.commitHash === "string" && rawTarget.commitHash.trim() ? rawTarget.commitHash.trim() : null;
  const rawSubject = typeof rawTarget.subject === "string" && rawTarget.subject.trim() ? rawTarget.subject.trim() : null;
  const rawId = typeof rawTarget.id === "string" && rawTarget.id.trim() ? rawTarget.id.trim() : null;
  const rawLine =
    typeof rawTarget.line === "number" && Number.isSafeInteger(rawTarget.line) && rawTarget.line >= 1
      ? rawTarget.line
      : parsedPath.line || rawAnchor.line || null;

  if (!parsedPath.filePath && !rawSymbol && !rawCommit) {
    return { valid: false, reason: "invalid-target" };
  }

  const allowedKinds = new Set(["file", "symbol", "recent-change", "node", "edge"]);
  let kind = typeof rawTarget.kind === "string" && allowedKinds.has(rawTarget.kind.trim()) ? rawTarget.kind.trim() : null;
  if (!kind) {
    if (rawCommit && !parsedPath.filePath && !rawSymbol) kind = "recent-change";
    else if (rawSymbol) kind = "symbol";
    else kind = "file";
  }

  return {
    valid: true,
    kind,
    rawFilePath: parsedPath.filePath,
    line: rawLine,
    symbol: rawSymbol,
    commitHash: rawCommit,
    subject: rawSubject,
    id: rawId
  };
}

function csFindSymbolLineInLines(lines, symbolName) {
  if (!Array.isArray(lines) || !symbolName) return null;
  const declarations = sgBuildLineDeclarations(lines);
  const exactDecl = declarations.find((d) => d.name === symbolName);
  if (exactDecl) return exactDecl.line;

  const esc = csEscapeRegExp(symbolName);
  const declRe = new RegExp(
    `(?:export\\s+(?:default\\s+)?(?:async\\s+)?(?:function|class|const|let|var)|function|class|def|func|const|let|var)\\s+${esc}\\b|^\\s*(?:async\\s+)?${esc}\\s*\\(`
  );
  for (let i = 0; i < lines.length; i++) {
    if (declRe.test(lines[i])) return i + 1;
  }
  const wordRe = new RegExp(`\\b${esc}\\b`);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("#")) continue;
    if (wordRe.test(lines[i])) return i + 1;
  }
  return null;
}

function csResolveSymbolAcrossRepo(safeRoot, fileCache, symbolName) {
  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const codeFiles = (Array.isArray(structure.files) ? structure.files : [])
    .filter((f) => f && typeof f.relPath === "string" && !ciIsInternalPath(f.relPath) && sgIsCodeFile(f.relPath))
    .sort((a, b) => {
      const ta = sgIsTestFile(a.relPath);
      const tb = sgIsTestFile(b.relPath);
      if (ta !== tb) return ta ? 1 : -1;
      return a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0;
    })
    .slice(0, STUDY_GUIDE_LIMITS.maxScannedCodeFiles);

  let fallbackCandidate = null;
  for (const f of codeFiles) {
    const info = ciReadFileForAnchors(safeRoot, fileCache, f.relPath);
    if (!info.exists || info.content === null) continue;
    const lines = info.content.split(/\r?\n/);
    const decls = sgBuildLineDeclarations(lines);
    const decl = decls.find((d) => d.name === symbolName);
    if (decl) {
      return { filePath: f.relPath, line: decl.line, info };
    }
    const syms = extractFileSymbols(safeRoot, f.relPath);
    const inExtracted =
      syms.exports.includes(symbolName) ||
      syms.functions.includes(symbolName) ||
      syms.classes.includes(symbolName);
    const line = csFindSymbolLineInLines(lines, symbolName);
    if (inExtracted && line) {
      return { filePath: f.relPath, line, info };
    }
    if (!fallbackCandidate && line) {
      fallbackCandidate = { filePath: f.relPath, line, info };
    }
  }
  return fallbackCandidate;
}

function csPlainRolePhrase(relPath) {
  const role = classifyFileRole(relPath).role;
  if (role === "Test / Verification") return "automated test checks";
  if (role === "Visual UI / View") return "visual interface logic";
  if (role === "State / ViewModel") return "application state handling";
  if (role === "Config / Docs") return "project setup and docs";
  if (role === "Core Logic / Service") return "core project logic";
  return "project behavior";
}

function csMatchStudyGuideCard(guide, filePath, symbol) {
  const cards = Array.isArray(guide?.cards) ? guide.cards : [];
  if (cards.length === 0) return null;

  let best = null;
  let bestScore = -1;

  for (const card of cards) {
    if (!card || typeof card.id !== "string") continue;
    let matchScore = 0;
    const anchors = Array.isArray(card.anchors) ? card.anchors : [];
    const symbols = Array.isArray(card.symbols) ? card.symbols : [];
    const relatedFiles = Array.isArray(card.relatedFiles) ? card.relatedFiles : [];

    for (const a of anchors) {
      if (a && a.filePath === filePath) {
        matchScore += 100;
        if (symbol && a.symbol === symbol) matchScore += 50;
      }
    }
    if (symbol && symbols.includes(symbol)) {
      matchScore += 40;
    }
    if (relatedFiles.includes(filePath)) {
      matchScore += 30;
    }

    if (matchScore <= 0) continue;
    const totalScore = matchScore * 1000 + (Number.isFinite(card.score) ? card.score : 0);
    if (
      totalScore > bestScore ||
      (totalScore === bestScore && best && card.id < best.id)
    ) {
      bestScore = totalScore;
      best = card;
    }
  }

  return best;
}

function csComputeMetrics(beats) {
  const s1 = csSplitSentences(beats.whyItExists.text);
  const s2 = csSplitSentences(beats.conceptTechnique.text);
  const s3 = csSplitSentences(beats.connectsTo.text);
  const allSentences = [...s1, ...s2, ...s3];
  const maxWordsInSentence = allSentences.reduce((max, s) => Math.max(max, csCountWords(s)), 0);
  const totalWords = csCountWords(beats.whyItExists.text) + csCountWords(beats.conceptTechnique.text) + csCountWords(beats.connectsTo.text);
  const estimatedReadSeconds = totalWords > 0 ? Math.max(1, Math.round(totalWords / 3.0)) : 0;
  const withinBound =
    s1.length >= 1 &&
    s1.length <= CURATOR_STORY_LIMITS.maxSentencesPerBeat &&
    s2.length >= 1 &&
    s2.length <= CURATOR_STORY_LIMITS.maxSentencesPerBeat &&
    s3.length >= 1 &&
    s3.length <= CURATOR_STORY_LIMITS.maxSentencesPerBeat &&
    maxWordsInSentence <= CURATOR_STORY_LIMITS.maxWordsPerSentence &&
    totalWords <= CURATOR_STORY_LIMITS.maxTotalWords &&
    estimatedReadSeconds <= CURATOR_STORY_LIMITS.maxReadSeconds;

  return {
    totalWords,
    estimatedReadSeconds,
    sentencesPerBeat: {
      whyItExists: s1.length,
      conceptTechnique: s2.length,
      connectsTo: s3.length
    },
    withinBound
  };
}

function csBalanceTotalWordBudget(beats) {
  const keys = ["whyItExists", "conceptTechnique", "connectsTo"];
  const countAll = () => keys.reduce((sum, k) => sum + csCountWords(beats[k].text), 0);

  if (countAll() <= CURATOR_STORY_LIMITS.maxTotalWords) return;

  // First pass: drop extra second sentences if total exceeds budget
  for (const key of ["whyItExists", "connectsTo", "conceptTechnique"]) {
    if (countAll() <= CURATOR_STORY_LIMITS.maxTotalWords) break;
    const sents = csSplitSentences(beats[key].text);
    if (sents.length > 1) {
      // Prefer keeping the sentence with richer info (for conceptTechnique keep summary if > 1)
      const kept = key === "conceptTechnique" ? sents[1] : sents[0];
      const bounded = csEnforceBeatBounds(kept, 1, CURATOR_STORY_LIMITS.maxWordsPerSentence);
      beats[key].text = bounded.text;
      beats[key].sentences = bounded.sentences;
    }
  }

  // Second pass: trim individual beat word counts proportionately if still over budget
  if (countAll() > CURATOR_STORY_LIMITS.maxTotalWords) {
    const perBeatMax = Math.floor(CURATOR_STORY_LIMITS.maxTotalWords / 3);
    for (const key of keys) {
      if (countAll() <= CURATOR_STORY_LIMITS.maxTotalWords) break;
      const bounded = csEnforceBeatBounds(beats[key].text, 1, perBeatMax);
      beats[key].text = bounded.text;
      beats[key].sentences = bounded.sentences;
    }
  }
}

function csBuildFailureStory({ scopeKind, reason, checkedAt, title }) {
  const reasonLine =
    reason === "out-of-workspace"
      ? "The requested target points outside the active project directory."
      : reason === "invalid-target"
      ? "No valid file, symbol, or change target was provided."
      : "This target could not be found in the current workspace.";

  const b1 = csEnforceBeatBounds(reasonLine);
  const b2 = csEnforceBeatBounds("No matching study card applies because the target is unavailable.");
  const b3 = csEnforceBeatBounds("Select an existing project file or symbol to trace connections.");

  const beats = {
    whyItExists: {
      id: "whyItExists",
      label: "Why it exists",
      text: b1.text,
      sentences: b1.sentences,
      anchors: []
    },
    conceptTechnique: {
      id: "conceptTechnique",
      label: "Concept / Technique",
      text: b2.text,
      sentences: b2.sentences,
      anchors: [],
      cardId: null,
      cardSlug: null,
      cardTitle: null,
      cardCategory: null
    },
    connectsTo: {
      id: "connectsTo",
      label: "Connects to",
      text: b3.text,
      sentences: b3.sentences,
      anchors: [],
      neighbors: []
    }
  };

  return {
    schemaVersion: 1,
    ok: false,
    found: false,
    reason,
    derivedAt: checkedAt,
    target: {
      kind: scopeKind || "file",
      filePath: null,
      symbol: null,
      line: null,
      anchor: null,
      commitHash: null
    },
    title: title || "Unavailable target",
    beats,
    anchors: [],
    spokenText: [b1.text, b2.text, b3.text].join(" "),
    explainHandoff: {
      scopeKind: scopeKind || "file",
      filePath: null,
      symbol: null,
      anchorRef: null,
      cardId: null,
      title: title || "Unavailable target"
    },
    metrics: csComputeMetrics(beats),
    aiUsed: false,
    aiFallback: false,
    aiFallbackReason: null
  };
}

/**
 * Pure deterministic 3-beat Museum Audio Guide story builder (Story 15.2, FR-11, SM-4).
 *
 * Derives a bounded ~20-second plain-English 3-beat story (`Why it exists`,
 * `Concept / Technique` cross-linked to a real `deriveStudyGuide` card, and
 * `Connects to` via `scanImportGraph`) from disk files, symbols, comments, and
 * optional git history (behind `hasGitMarker`). Zero network calls, zero AI keys,
 * zero `.zcode/` writes, and every emitted anchor verified on disk via `ciVerifyAnchor`.
 *
 * @param {string} workspaceRoot
 * @param {string|object} target
 * @param {{ checkedAt?: string, studyGuide?: object }} [options]
 * @returns {object}
 */
export function buildDeterministicCuratorStory(workspaceRoot, target, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt =
    typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim() ? resolve(workspaceRoot) : null;
  const parsed = csNormalizeRawTarget(target);

  if (!safeRoot || !existsSync(safeRoot)) {
    return csBuildFailureStory({
      scopeKind: parsed.valid ? parsed.kind : "file",
      reason: parsed.valid ? "target-not-found" : parsed.reason,
      checkedAt,
      title: "Unavailable workspace"
    });
  }

  if (!parsed.valid) {
    return csBuildFailureStory({
      scopeKind: "file",
      reason: parsed.reason,
      checkedAt,
      title: "Invalid target"
    });
  }

  const fileCache = new Map();
  let resolvedFilePath = null;
  let resolvedLine = parsed.line;
  let resolvedSymbol = parsed.symbol;
  let resolvedCommitHash = parsed.commitHash;
  let commitSubject = parsed.subject ? csSanitizeSnippet(parsed.subject, 10) : null;

  // Check path containment BEFORE any disk read or git call
  if (parsed.rawFilePath) {
    const resolved = resolveWorkspacePath(safeRoot, parsed.rawFilePath);
    if (!resolved || ciIsInternalPath(resolved.rel)) {
      return csBuildFailureStory({
        scopeKind: parsed.kind,
        reason: "out-of-workspace",
        checkedAt,
        title: "Out-of-workspace target"
      });
    }
    resolvedFilePath = resolved.rel;
  }

  // Git commit lookup (strictly behind hasGitMarker)
  const hasGit = hasGitMarker(safeRoot);
  if (hasGit && (parsed.kind === "recent-change" || parsed.commitHash)) {
    const timeline = buildChangeTimeline(safeRoot, { maxCommits: 40, sinceDays: 0 });
    const commits = Array.isArray(timeline?.commits) ? timeline.commits : [];
    let matchedCommit = null;
    if (parsed.commitHash) {
      matchedCommit = commits.find(
        (c) => c.hash === parsed.commitHash || (parsed.commitHash.length >= 4 && c.hash.startsWith(parsed.commitHash))
      ) || null;
    } else if (resolvedFilePath) {
      matchedCommit = commits.find((c) => Array.isArray(c.files) && c.files.includes(resolvedFilePath)) || null;
    } else {
      matchedCommit = commits[0] || null;
    }

    if (matchedCommit) {
      resolvedCommitHash = matchedCommit.hash;
      if (!commitSubject && matchedCommit.subject) {
        commitSubject = csSanitizeSnippet(matchedCommit.subject, 10);
      }
      if (!resolvedFilePath) {
        for (const f of matchedCommit.files || []) {
          if (ciIsInternalPath(f)) continue;
          const res = resolveWorkspacePath(safeRoot, f);
          if (!res || ciIsInternalPath(res.rel)) continue;
          const info = ciReadFileForAnchors(safeRoot, fileCache, res.rel);
          if (info.exists && info.content !== null) {
            resolvedFilePath = res.rel;
            break;
          }
        }
      }
    } else {
      resolvedCommitHash = null;
      if (!resolvedFilePath) {
        return csBuildFailureStory({
          scopeKind: parsed.kind,
          reason: "target-not-found",
          checkedAt,
          title: "Change not found"
        });
      }
    }
  } else if (!hasGit && parsed.commitHash && !resolvedFilePath) {
    return csBuildFailureStory({
      scopeKind: parsed.kind,
      reason: "target-not-found",
      checkedAt,
      title: "Change not found"
    });
  }

  // Symbol lookup when filePath is omitted
  if (!resolvedFilePath && resolvedSymbol) {
    const symMatch = csResolveSymbolAcrossRepo(safeRoot, fileCache, resolvedSymbol);
    if (!symMatch) {
      return csBuildFailureStory({
        scopeKind: parsed.kind,
        reason: "target-not-found",
        checkedAt,
        title: resolvedSymbol
      });
    }
    resolvedFilePath = symMatch.filePath;
    if (!resolvedLine) resolvedLine = symMatch.line;
  }

  if (!resolvedFilePath) {
    return csBuildFailureStory({
      scopeKind: parsed.kind,
      reason: "target-not-found",
      checkedAt,
      title: "Target not found"
    });
  }

  const targetInfo = ciReadFileForAnchors(safeRoot, fileCache, resolvedFilePath);
  if (!targetInfo.exists || targetInfo.content === null || targetInfo.lineCount < 1) {
    return csBuildFailureStory({
      scopeKind: parsed.kind,
      reason: "target-not-found",
      checkedAt,
      title: basename(resolvedFilePath)
    });
  }

  const targetLines = targetInfo.content.split(/\r?\n/);
  const declarations = sgBuildLineDeclarations(targetLines);
  const fileSymbols = extractFileSymbols(safeRoot, resolvedFilePath);
  const fileComments = sgExtractComments(targetInfo.content);

  // If symbol is explicitly specified with a filePath, locate its declaration line in that file
  if (resolvedSymbol) {
    const symLine = csFindSymbolLineInLines(targetLines, resolvedSymbol);
    if (!symLine && parsed.kind === "symbol") {
      return csBuildFailureStory({
        scopeKind: parsed.kind,
        reason: "target-not-found",
        checkedAt,
        title: resolvedSymbol
      });
    }
    if (symLine && !resolvedLine) resolvedLine = symLine;
  }

  if (!resolvedLine || resolvedLine < 1 || resolvedLine > targetInfo.lineCount) {
    if (declarations.length > 0) {
      resolvedLine = declarations[0].line;
    } else {
      resolvedLine = 1;
    }
  }

  if (!resolvedSymbol) {
    resolvedSymbol =
      sgFindEnclosingSymbol(declarations, resolvedLine, fileSymbols.exports) ||
      fileSymbols.functions[0] ||
      fileSymbols.classes[0] ||
      null;
  }

  const targetAnchor = ciVerifyAnchor(safeRoot, fileCache, resolvedFilePath, resolvedLine, resolvedSymbol);
  if (!targetAnchor) {
    return csBuildFailureStory({
      scopeKind: parsed.kind,
      reason: "target-not-found",
      checkedAt,
      title: basename(resolvedFilePath)
    });
  }

  // Latest commit touching this file (when git exists and no commitSubject yet)
  if (hasGit && !commitSubject) {
    const timeline = buildChangeTimeline(safeRoot, { maxCommits: 25, sinceDays: 0 });
    const latestForFile = (timeline?.commits || []).find(
      (c) => Array.isArray(c.files) && c.files.includes(resolvedFilePath)
    );
    if (latestForFile) {
      if (!resolvedCommitHash) resolvedCommitHash = latestForFile.hash;
      if (latestForFile.subject) commitSubject = csSanitizeSnippet(latestForFile.subject, 10);
    }
  }

  // Study Guide card cross-link (lazy, read-only)
  const guide = opts.studyGuide && Array.isArray(opts.studyGuide.cards)
    ? opts.studyGuide
    : deriveStudyGuide(safeRoot, { checkedAt });
  const matchedCard = csMatchStudyGuideCard(guide, resolvedFilePath, resolvedSymbol);

  // Import graph neighbors (outgoing imports + incoming callers)
  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const codePathsSet = new Set(
    (Array.isArray(structure.files) ? structure.files : [])
      .filter((f) => f && typeof f.relPath === "string" && !ciIsInternalPath(f.relPath) && sgIsCodeFile(f.relPath))
      .map((f) => f.relPath)
      .slice(0, STUDY_GUIDE_LIMITS.maxScannedCodeFiles - 1)
  );
  codePathsSet.add(resolvedFilePath);
  const importGraph = scanImportGraph(safeRoot, {
    filePaths: [...codePathsSet],
    maxFiles: STUDY_GUIDE_LIMITS.maxScannedCodeFiles
  });

  const outgoingPaths = [...(importGraph.adjacency.get(resolvedFilePath) || [])]
    .filter((p) => p !== resolvedFilePath && !p.startsWith("node_modules:") && !ciIsInternalPath(p))
    .sort();
  const incomingPaths = [...(importGraph.reverseEdges.get(resolvedFilePath) || [])]
    .filter((p) => p !== resolvedFilePath && !p.startsWith("node_modules:") && !ciIsInternalPath(p))
    .sort();

  const neighbors = [];
  const seenNeighbors = new Set();
  const pushNeighbor = (direction, nPath) => {
    if (neighbors.length >= CURATOR_STORY_LIMITS.maxNeighbors) return;
    const key = `${direction}:${nPath}`;
    if (seenNeighbors.has(key)) return;
    const nInfo = ciReadFileForAnchors(safeRoot, fileCache, nPath);
    if (!nInfo.exists || nInfo.lineCount < 1) return;
    let line = 1;
    let nSym = null;
    if (direction === "imported-by") {
      const impLine = ciFindImportLine(nInfo, safeRoot, nPath, resolvedFilePath);
      if (impLine) line = impLine;
    } else if (nInfo.content !== null) {
      const nDecls = sgBuildLineDeclarations(nInfo.content.split(/\r?\n/));
      if (nDecls[0]) {
        line = nDecls[0].line;
        nSym = nDecls[0].name;
      }
    }
    const anchor = ciVerifyAnchor(safeRoot, fileCache, nPath, line, nSym);
    if (!anchor) return;
    seenNeighbors.add(key);
    neighbors.push({
      direction,
      filePath: nPath,
      label: basename(nPath),
      anchor
    });
  };

  const maxPairs = Math.max(incomingPaths.length, outgoingPaths.length);
  for (let i = 0; i < maxPairs && neighbors.length < CURATOR_STORY_LIMITS.maxNeighbors; i++) {
    if (i < incomingPaths.length) pushNeighbor("imported-by", incomingPaths[i]);
    if (i < outgoingPaths.length) pushNeighbor("imports", outgoingPaths[i]);
  }

  // Beat 1: Why it exists
  const shortFile = basename(resolvedFilePath);
  const subjectName = resolvedSymbol || shortFile;
  const nearCommentObj =
    fileComments.snippets.find((s) => s.line <= resolvedLine && resolvedLine - s.line <= 5) ||
    fileComments.snippets[0] ||
    null;
  const cleanComment = nearCommentObj ? csSanitizeSnippet(nearCommentObj.text, 11) : "";
  const plainRole = csPlainRolePhrase(resolvedFilePath);

  let whyText = "";
  if (parsed.kind === "recent-change" && commitSubject) {
    whyText = `${shortFile} changed in "${commitSubject}" to update ${resolvedSymbol || plainRole}.`;
  } else if (cleanComment) {
    const loc = resolvedSymbol ? `${resolvedSymbol} in ${shortFile}` : shortFile;
    whyText = `${loc} handles: ${cleanComment}.`;
  } else if (fileSymbols.exports.length > 0) {
    const expList = fileSymbols.exports.slice(0, 2).join(" and ");
    whyText = `${shortFile} defines ${expList} for ${plainRole}.`;
  } else {
    whyText = `${shortFile} handles ${plainRole} in this project.`;
  }
  const b1 = csEnforceBeatBounds(whyText);
  const b1Anchors = sgCollectAnchors(
    safeRoot,
    fileCache,
    [
      { filePath: targetAnchor.filePath, line: targetAnchor.line, symbol: targetAnchor.symbol },
      ...(declarations[0] && declarations[0].line !== targetAnchor.line
        ? [{ filePath: resolvedFilePath, line: declarations[0].line, symbol: declarations[0].name }]
        : [])
    ],
    CURATOR_STORY_LIMITS.maxAnchorsPerBeat
  );

  // Beat 2: Concept / Technique (cross-linked to real Study Guide card when matched)
  let conceptText = "";
  let b2AnchorCandidates = [];
  if (matchedCard) {
    const cardSummary = csSanitizeSnippet(matchedCard.summary, 20);
    const summarySentence = cardSummary ? csEnsureSentenceEnding(cardSummary) : "";
    conceptText = summarySentence
      ? `Applies ${matchedCard.title} (${matchedCard.category}). ${summarySentence}`
      : `Applies ${matchedCard.title} (${matchedCard.category}) in this module.`;
    const cardAnchorsForFile = (matchedCard.anchors || []).filter((a) => a.filePath === resolvedFilePath);
    const otherCardAnchors = (matchedCard.anchors || []).filter((a) => a.filePath !== resolvedFilePath);
    b2AnchorCandidates = [
      ...cardAnchorsForFile.map((a) => ({ filePath: a.filePath, line: a.line, symbol: a.symbol })),
      { filePath: targetAnchor.filePath, line: targetAnchor.line, symbol: targetAnchor.symbol },
      ...otherCardAnchors.map((a) => ({ filePath: a.filePath, line: a.line, symbol: a.symbol }))
    ];
  } else {
    if (fileSymbols.exports.length > 0) {
      conceptText = `Exports ${fileSymbols.exports.slice(0, 2).join(" and ")} as direct helpers with no matched pattern card.`;
    } else if (fileSymbols.functions.length > 0) {
      conceptText = `Runs direct logic inside ${fileSymbols.functions.slice(0, 2).join(" and ")} in ${shortFile}.`;
    } else {
      conceptText = `Runs standalone script logic in ${shortFile} without a shared pattern card.`;
    }
    b2AnchorCandidates = [{ filePath: targetAnchor.filePath, line: targetAnchor.line, symbol: targetAnchor.symbol }];
  }
  const b2 = csEnforceBeatBounds(conceptText);
  const b2Anchors = sgCollectAnchors(safeRoot, fileCache, b2AnchorCandidates, CURATOR_STORY_LIMITS.maxAnchorsPerBeat);

  // Beat 3: Connects to
  const importNames = neighbors.filter((n) => n.direction === "imports").map((n) => n.label).slice(0, 2);
  const callerNames = neighbors.filter((n) => n.direction === "imported-by").map((n) => n.label).slice(0, 2);
  let connectsText = "";
  if (importNames.length > 0 && callerNames.length > 0) {
    connectsText = `Imports ${importNames.join(" and ")} and supplies ${callerNames.join(" and ")}.`;
  } else if (importNames.length > 0) {
    connectsText = `Imports ${importNames.join(" and ")} to run its work.`;
  } else if (callerNames.length > 0) {
    connectsText = `Imported by ${callerNames.join(" and ")} across this project.`;
  } else {
    connectsText = `${shortFile} stands alone with no local imports or callers.`;
  }
  const b3 = csEnforceBeatBounds(connectsText);

  const b3AnchorCandidates = [];
  for (const n of neighbors) {
    if (n.direction === "imports") {
      const impLine = ciFindImportLine(targetInfo, safeRoot, resolvedFilePath, n.filePath);
      if (impLine) b3AnchorCandidates.push({ filePath: resolvedFilePath, line: impLine, symbol: null });
    }
    b3AnchorCandidates.push({ filePath: n.anchor.filePath, line: n.anchor.line, symbol: n.anchor.symbol });
  }
  b3AnchorCandidates.push({ filePath: targetAnchor.filePath, line: targetAnchor.line, symbol: targetAnchor.symbol });
  const b3Anchors = sgCollectAnchors(safeRoot, fileCache, b3AnchorCandidates, CURATOR_STORY_LIMITS.maxAnchorsPerBeat);

  const beats = {
    whyItExists: {
      id: "whyItExists",
      label: "Why it exists",
      text: b1.text,
      sentences: b1.sentences,
      anchors: b1Anchors
    },
    conceptTechnique: {
      id: "conceptTechnique",
      label: "Concept / Technique",
      text: b2.text,
      sentences: b2.sentences,
      anchors: b2Anchors,
      cardId: matchedCard ? matchedCard.id : null,
      cardSlug: matchedCard ? matchedCard.slug : null,
      cardTitle: matchedCard ? matchedCard.title : null,
      cardCategory: matchedCard ? matchedCard.category : null
    },
    connectsTo: {
      id: "connectsTo",
      label: "Connects to",
      text: b3.text,
      sentences: b3.sentences,
      anchors: b3Anchors,
      neighbors
    }
  };

  csBalanceTotalWordBudget(beats);

  const flatAnchors = [];
  const seenRefs = new Set();
  for (const a of [targetAnchor, ...b1Anchors, ...b2Anchors, ...b3Anchors, ...neighbors.map((n) => n.anchor)]) {
    if (a && !seenRefs.has(a.ref)) {
      seenRefs.add(a.ref);
      flatAnchors.push(a);
    }
  }

  const title = resolvedSymbol && resolvedSymbol !== shortFile ? `${resolvedSymbol} (${shortFile})` : resolvedFilePath;

  return {
    schemaVersion: 1,
    ok: true,
    found: true,
    reason: null,
    derivedAt: checkedAt,
    target: {
      kind: parsed.kind,
      filePath: resolvedFilePath,
      symbol: resolvedSymbol,
      line: targetAnchor.line,
      anchor: targetAnchor,
      commitHash: resolvedCommitHash || null
    },
    title,
    beats,
    anchors: flatAnchors,
    spokenText: [beats.whyItExists.text, beats.conceptTechnique.text, beats.connectsTo.text].filter(Boolean).join(" "),
    explainHandoff: {
      scopeKind: parsed.kind,
      filePath: resolvedFilePath,
      symbol: resolvedSymbol,
      anchorRef: targetAnchor.ref,
      cardId: matchedCard ? matchedCard.id : null,
      title
    },
    metrics: csComputeMetrics(beats),
    aiUsed: false,
    aiFallback: false,
    aiFallbackReason: null
  };
}

function csCollectIdentifierTokens(story) {
  const tokens = [
    story?.target?.filePath,
    story?.target?.filePath ? basename(story.target.filePath) : null,
    story?.target?.symbol,
    ...(story?.beats?.connectsTo?.neighbors || []).flatMap((n) => [n?.filePath, n?.label]),
    ...(story?.anchors || []).flatMap((a) => [a?.filePath, a?.symbol])
  ];
  return tokens.filter((t) => typeof t === "string" && t.trim());
}

async function tryOptionalAiCuratorPolish(deterministicStory, options = {}) {
  const apiKey = process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return { ok: false, reason: null, polished: null };
  }
  const baseUrl = String(
    options.baseUrl || process.env.VIBE_DEBRIEF_OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const model = String(options.model || process.env.VIBE_DEBRIEF_MODEL || "gemini-2.5-flash");
  const timeoutMs =
    Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
      ? Math.min(Number(options.timeoutMs), 15000)
      : CURATOR_STORY_LIMITS.aiTimeoutMs;

  const sys = [
    "Rewrite this 3-beat code guide into crisp, plain active English for a ~20-second audio read.",
    "Keep each beat to 1 or 2 short sentences (<= 22 words per sentence, <= 66 words total across all 3 beats).",
    "Keep real file paths and symbol names exact. Never use jargon like STE-80, Rungs, Decoder, Debrief, FlowDiff, ELI5, or Diff.",
    'Return strict JSON: { "whyItExists": "...", "conceptTechnique": "...", "connectsTo": "..." }'
  ].join("\n");

  const userPayload = {
    title: deterministicStory.title,
    target: {
      kind: deterministicStory.target?.kind,
      filePath: deterministicStory.target?.filePath,
      symbol: deterministicStory.target?.symbol
    },
    cardTitle: deterministicStory.beats?.conceptTechnique?.cardTitle || null,
    neighbors: (deterministicStory.beats?.connectsTo?.neighbors || []).map((n) => ({
      direction: n.direction,
      filePath: n.filePath
    })),
    draft: {
      whyItExists: deterministicStory.beats.whyItExists.text,
      conceptTechnique: deterministicStory.beats.conceptTechnique.text,
      connectsTo: deterministicStory.beats.connectsTo.text
    }
  };

  let res;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: sys },
          { role: "user", content: JSON.stringify(userPayload) }
        ],
        temperature: 0.2
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    const isTimeout =
      err?.name === "TimeoutError" ||
      err?.name === "AbortError" ||
      /timeout|aborted/i.test(String(err?.message || ""));
    return { ok: false, reason: isTimeout ? "timeout" : "network-error", polished: null };
  }

  if (!res || !res.ok) {
    return { ok: false, reason: "http-error", polished: null };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: "invalid-response", polished: null };
  }

  const rawContent = data?.choices?.[0]?.message?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    return { ok: false, reason: "invalid-response", polished: null };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    return { ok: false, reason: "invalid-response", polished: null };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "invalid-response", polished: null };
  }

  const rawBeats = {};
  for (const key of ["whyItExists", "conceptTechnique", "connectsTo"]) {
    if (typeof parsed[key] !== "string" || !parsed[key].trim()) {
      return { ok: false, reason: "invalid-response", polished: null };
    }
    rawBeats[key] = parsed[key].replace(/\s+/g, " ").trim();
  }

  // Strict SM-4 & C3 post-validation before accepting AI prose
  const identifierTokens = csCollectIdentifierTokens(deterministicStory);
  const candidateBeats = {
    whyItExists: {
      ...deterministicStory.beats.whyItExists,
      text: rawBeats.whyItExists,
      sentences: csSplitSentences(rawBeats.whyItExists)
    },
    conceptTechnique: {
      ...deterministicStory.beats.conceptTechnique,
      text: rawBeats.conceptTechnique,
      sentences: csSplitSentences(rawBeats.conceptTechnique)
    },
    connectsTo: {
      ...deterministicStory.beats.connectsTo,
      text: rawBeats.connectsTo,
      sentences: csSplitSentences(rawBeats.connectsTo)
    }
  };

  const metrics = csComputeMetrics(candidateBeats);
  if (!metrics.withinBound) {
    return { ok: false, reason: "policy-rejected", polished: null };
  }

  for (const key of ["whyItExists", "conceptTechnique", "connectsTo"]) {
    if (csHasC3Violation(candidateBeats[key].text, identifierTokens)) {
      return { ok: false, reason: "policy-rejected", polished: null };
    }
  }

  return {
    ok: true,
    reason: null,
    polished: {
      beats: candidateBeats,
      metrics,
      spokenText: [candidateBeats.whyItExists.text, candidateBeats.conceptTechnique.text, candidateBeats.connectsTo.text].join(" ")
    }
  };
}

/**
 * Bounded ~20s curator story builder with optional AI polish & offline fallback (Story 15.2).
 *
 * Always derives the complete 3-beat deterministic story first. Runs optional AI
 * polish ONLY when `VIBE_DEBRIEF_OPENAI_KEY` or `OPENAI_API_KEY` is set and the target
 * resolved cleanly (`ok === true`), falling back cleanly without throwing on any error,
 * timeout, or C3/SM-4 policy rejection while preserving grounded anchors and card IDs.
 *
 * @param {string} workspaceRoot
 * @param {string|object} target
 * @param {{ checkedAt?: string, studyGuide?: object, timeoutMs?: number, baseUrl?: string, model?: string }} [options]
 * @returns {Promise<object>}
 */
export async function buildCuratorStory(workspaceRoot, target, options = {}) {
  const deterministic = buildDeterministicCuratorStory(workspaceRoot, target, options);
  if (!deterministic.ok) {
    return deterministic;
  }

  const aiResult = await tryOptionalAiCuratorPolish(deterministic, options);
  if (!aiResult.ok) {
    if (aiResult.reason) {
      return {
        ...deterministic,
        aiUsed: false,
        aiFallback: true,
        aiFallbackReason: aiResult.reason
      };
    }
    return deterministic;
  }

  return {
    ...deterministic,
    beats: aiResult.polished.beats,
    spokenText: aiResult.polished.spokenText,
    metrics: aiResult.polished.metrics,
    aiUsed: true,
    aiFallback: false,
    aiFallbackReason: null
  };
}

// ============================================================================
// Story 16.1 — Side-Channel Isolation Contract & Scoped Context (FR-12, OQ-5)
// ============================================================================

export const SIDE_CHANNEL_TRANSPORT_ID = "mcp-server-isolated-get-state";

export const SIDE_CHANNEL_SCOPE_KINDS = Object.freeze([
  "file",
  "symbol",
  "node",
  "edge",
  "recent-change",
  "ai-reply"
]);

export const SIDE_CHANNEL_STARTER_CHIPS = Object.freeze([
  "Why is this needed?",
  "Walk me through line by line"
]);

export const SIDE_CHANNEL_LIMITS = Object.freeze({
  maxQuestionChars: 600,
  maxQuoteChars: 800,
  maxSnippetLines: 40,
  maxSnippetChars: 2400,
  maxSymbols: 12,
  maxNeighbors: 6,
  maxHunkLines: 30,
  maxAnchors: 8,
  maxAnswerChars: 2000,
  aiTimeoutMs: 15000
});

const SIDE_CHANNEL_NO_KEY_NOTICE =
  "No AI model key is configured — showing local facts from your files.";
const SIDE_CHANNEL_TIMEOUT_NOTICE =
  "Answer timed out after waiting for the model — showing local facts from your files. You can retry.";
const SIDE_CHANNEL_FALLBACK_NOTICE =
  "Could not reach a model answer right now — showing local facts from your files. You can retry.";

function scStrOrNull(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function scEmptyContext(scopeKind = "file", overrides = {}) {
  const safeKind = SIDE_CHANNEL_SCOPE_KINDS.includes(scopeKind) ? scopeKind : "file";
  return {
    schemaVersion: 1,
    scopeKind: safeKind,
    artifact: {
      title: overrides.title || "Unavailable item",
      filePath: overrides.filePath || null,
      symbol: overrides.symbol || null,
      line: overrides.line || null,
      anchor: overrides.anchor || null,
      commitHash: overrides.commitHash || null,
      subject: overrides.subject || null,
      quote: overrides.quote || null,
      quoteSource: overrides.quoteSource || null
    },
    facts: {
      role: null,
      snippet: null,
      symbols: [],
      neighbors: [],
      hunkSummary: null,
      studyCard: null,
      anchors: []
    }
  };
}

function scNormalizeScopeInput(scopeInput) {
  if (typeof scopeInput === "string") {
    const trimmed = scopeInput.trim();
    if (!trimmed) return { valid: false, reason: "invalid-scope" };
    const parsed = csParseAnchorRef(trimmed);
    if (!parsed.filePath) return { valid: false, reason: "invalid-scope" };
    return {
      valid: true,
      scopeKind: "file",
      rawFilePath: parsed.filePath,
      anchorFilePath: null,
      line: parsed.line,
      symbol: null,
      commitHash: null,
      subject: null,
      title: null,
      cardId: null,
      source: null,
      hasQuoteField: false,
      rawQuote: null,
      useLastAssistantMessage: undefined
    };
  }

  if (!scopeInput || typeof scopeInput !== "object" || Array.isArray(scopeInput)) {
    return { valid: false, reason: "invalid-scope" };
  }

  const rawKind = scStrOrNull(scopeInput.scopeKind) || scStrOrNull(scopeInput.kind);
  if (rawKind && !SIDE_CHANNEL_SCOPE_KINDS.includes(rawKind)) {
    return { valid: false, reason: "invalid-scope" };
  }

  const rawAnchorText = scStrOrNull(scopeInput.anchorRef) || "";
  const parsedAnchor = rawAnchorText ? csParseAnchorRef(rawAnchorText) : { filePath: "", line: null };
  const rawPathField =
    scStrOrNull(scopeInput.filePath) ||
    scStrOrNull(scopeInput.path) ||
    scStrOrNull(scopeInput.file) ||
    (parsedAnchor.filePath || null);
  const parsedPath = rawPathField ? csParseAnchorRef(rawPathField) : { filePath: "", line: null };
  const rawFilePath = parsedPath.filePath || null;
  const anchorFilePath = parsedAnchor.filePath || null;

  const rawLine =
    typeof scopeInput.line === "number" && Number.isSafeInteger(scopeInput.line) && scopeInput.line >= 1
      ? scopeInput.line
      : parsedPath.line || parsedAnchor.line || null;

  const symbol = scStrOrNull(scopeInput.symbol);
  const commitHash = scStrOrNull(scopeInput.commitHash);
  const subject = scStrOrNull(scopeInput.subject);
  const title = scStrOrNull(scopeInput.title);
  const cardId = scStrOrNull(scopeInput.cardId);
  const source = scStrOrNull(scopeInput.source);
  const hasQuoteField = typeof scopeInput.quote === "string";
  const rawQuote = hasQuoteField ? scopeInput.quote.replace(/\s+/g, " ").trim() : null;
  const useLastAssistantMessage = scopeInput.useLastAssistantMessage;

  let scopeKind = rawKind;
  if (!scopeKind) {
    if (hasQuoteField || useLastAssistantMessage === true) scopeKind = "ai-reply";
    else if (commitHash && !rawFilePath && !symbol) scopeKind = "recent-change";
    else if (symbol) scopeKind = "symbol";
    else scopeKind = "file";
  }

  if (scopeKind !== "ai-reply" && !rawFilePath && !symbol && !commitHash) {
    return { valid: false, reason: "invalid-scope" };
  }

  return {
    valid: true,
    scopeKind,
    rawFilePath,
    anchorFilePath,
    line: rawLine,
    symbol,
    commitHash,
    subject,
    title,
    cardId,
    source,
    hasQuoteField,
    rawQuote,
    useLastAssistantMessage
  };
}

function scBuildSnippet(lines, focusLine) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const maxLines = SIDE_CHANNEL_LIMITS.maxSnippetLines;
  const maxChars = SIDE_CHANNEL_LIMITS.maxSnippetChars;
  const safeFocus = Math.max(1, Math.min(lines.length, Number(focusLine) || 1));
  let startIdx = Math.max(0, safeFocus - 1 - 12);
  let endIdx = Math.min(lines.length, startIdx + maxLines);
  if (endIdx - startIdx < maxLines && startIdx > 0) {
    startIdx = Math.max(0, endIdx - maxLines);
  }

  const kept = [];
  let charCount = 0;
  for (let i = startIdx; i < endIdx; i++) {
    const lineText = lines[i];
    const addition = (kept.length > 0 ? 1 : 0) + lineText.length;
    if (kept.length > 0 && charCount + addition > maxChars) break;
    if (kept.length === 0 && lineText.length > maxChars) {
      kept.push(lineText.slice(0, maxChars));
      charCount = maxChars;
      break;
    }
    kept.push(lineText);
    charCount += addition;
  }

  return {
    startLine: startIdx + 1,
    endLine: startIdx + kept.length,
    text: kept.join("\n")
  };
}

function scBuildFileHunkSummary(safeRoot, relPath, commitHash) {
  if (!hasGitMarker(safeRoot) || !relPath) return null;
  let patch = getGitPatchHunks(safeRoot, {
    mode: "working-tree",
    maxLinesPerHunk: SIDE_CHANNEL_LIMITS.maxHunkLines
  });
  let pf = ((patch && patch.files) || []).find((f) => f && f.filePath === relPath) || null;
  if ((!pf || !Array.isArray(pf.hunks) || pf.hunks.length === 0) && commitHash) {
    patch = getGitPatchHunks(safeRoot, {
      mode: "commit",
      commitRef: commitHash,
      maxLinesPerHunk: SIDE_CHANNEL_LIMITS.maxHunkLines
    });
    pf = ((patch && patch.files) || []).find((f) => f && f.filePath === relPath) || null;
  }
  if (!pf || !Array.isArray(pf.hunks) || pf.hunks.length === 0) return null;

  const lines = [];
  for (const h of pf.hunks) {
    if (lines.length >= SIDE_CHANNEL_LIMITS.maxHunkLines) break;
    const headerSym = h.contextSymbol ? ` ${h.contextSymbol}` : "";
    lines.push(`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@${headerSym}`);
    for (const l of h.lines || []) {
      if (lines.length >= SIDE_CHANNEL_LIMITS.maxHunkLines) break;
      const prefix = l.type === "add" ? "+" : l.type === "del" ? "-" : " ";
      lines.push(`${prefix}${l.text}`);
    }
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

function scExtractRefsFromQuote(safeRoot, fileCache, quoteText) {
  const anchors = [];
  const seenRefs = new Set();
  const refRx = /(?:^|[\s(`"'\[])((?:\.\.[\\/])*(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,8})(?::(\d+))?(?=$|[\s)`"',.;:!?\]])/g;

  for (const m of String(quoteText || "").matchAll(refRx)) {
    if (anchors.length >= SIDE_CHANNEL_LIMITS.maxAnchors) break;
    const candPath = m[1];
    const candLine = m[2] ? Number(m[2]) : null;
    const resolved = resolveWorkspacePath(safeRoot, candPath);
    if (!resolved || ciIsInternalPath(resolved.rel)) continue;

    const info = ciReadFileForAnchors(safeRoot, fileCache, resolved.rel);
    if (!info.exists || info.lineCount < 1) continue;

    let sym = null;
    let line = candLine;
    if (info.content !== null) {
      const decls = sgBuildLineDeclarations(info.content.split(/\r?\n/));
      if (!line) {
        const mentionedDecl = decls.find((d) => new RegExp(`\\b${csEscapeRegExp(d.name)}\\b`).test(quoteText));
        if (mentionedDecl) {
          line = mentionedDecl.line;
          sym = mentionedDecl.name;
        }
      } else {
        sym = sgFindEnclosingSymbol(decls, line, extractFileSymbols(safeRoot, resolved.rel).exports);
      }
    }
    const verified = ciVerifyAnchor(safeRoot, fileCache, resolved.rel, line || 1, sym);
    if (!verified || seenRefs.has(verified.ref)) continue;
    seenRefs.add(verified.ref);
    anchors.push(verified);
  }
  return anchors;
}

function scMatchStudyCard(guide, filePath, symbol, explicitCardId) {
  const cards = Array.isArray(guide?.cards) ? guide.cards : [];
  if (explicitCardId) {
    const exact = cards.find(
      (c) =>
        c &&
        c.id === explicitCardId &&
        ((Array.isArray(c.relatedFiles) && c.relatedFiles.includes(filePath)) ||
          (Array.isArray(c.anchors) && c.anchors.some((a) => a && a.filePath === filePath)) ||
          (symbol && Array.isArray(c.symbols) && c.symbols.includes(symbol)))
    );
    if (exact) return exact;
  }
  return csMatchStudyGuideCard(guide, filePath, symbol);
}

function scPackTargetFacts({
  safeRoot,
  fileCache,
  resolvedFilePath,
  resolvedLine,
  resolvedSymbol,
  resolvedCommitHash,
  explicitCardId,
  extraAnchors = [],
  checkedAt,
  studyGuide
}) {
  const targetInfo = ciReadFileForAnchors(safeRoot, fileCache, resolvedFilePath);
  if (!targetInfo.exists || targetInfo.content === null || targetInfo.lineCount < 1) {
    return null;
  }

  const targetLines = targetInfo.content.split(/\r?\n/);
  const declarations = sgBuildLineDeclarations(targetLines);
  const fileSymbols = extractFileSymbols(safeRoot, resolvedFilePath);

  let effectiveLine = resolvedLine;
  let effectiveSymbol = resolvedSymbol;
  if (effectiveSymbol) {
    const symLine = csFindSymbolLineInLines(targetLines, effectiveSymbol);
    if (symLine && !effectiveLine) effectiveLine = symLine;
  }
  if (!effectiveLine || effectiveLine < 1 || effectiveLine > targetInfo.lineCount) {
    effectiveLine = declarations.length > 0 ? declarations[0].line : 1;
  }
  if (!effectiveSymbol) {
    effectiveSymbol =
      sgFindEnclosingSymbol(declarations, effectiveLine, fileSymbols.exports) ||
      fileSymbols.functions[0] ||
      fileSymbols.classes[0] ||
      null;
  }

  const targetAnchor = ciVerifyAnchor(safeRoot, fileCache, resolvedFilePath, effectiveLine, effectiveSymbol);
  if (!targetAnchor) return null;

  const symbols = [];
  const seenSyms = new Set();
  for (const sym of [
    effectiveSymbol,
    ...fileSymbols.exports,
    ...fileSymbols.functions,
    ...fileSymbols.classes,
    ...declarations.map((d) => d.name)
  ]) {
    if (symbols.length >= SIDE_CHANNEL_LIMITS.maxSymbols) break;
    if (typeof sym !== "string" || !sym.trim() || seenSyms.has(sym)) continue;
    seenSyms.add(sym);
    symbols.push(sym);
  }

  const structure = deriveRepoStructure(safeRoot, { maxFiles: 400, maxDirs: 200 });
  const codePathsSet = new Set(
    (Array.isArray(structure.files) ? structure.files : [])
      .filter((f) => f && typeof f.relPath === "string" && !ciIsInternalPath(f.relPath) && sgIsCodeFile(f.relPath))
      .map((f) => f.relPath)
      .slice(0, STUDY_GUIDE_LIMITS.maxScannedCodeFiles - 1)
  );
  codePathsSet.add(resolvedFilePath);
  const importGraph = scanImportGraph(safeRoot, {
    filePaths: [...codePathsSet],
    maxFiles: STUDY_GUIDE_LIMITS.maxScannedCodeFiles
  });

  const outgoingPaths = [...(importGraph.adjacency.get(resolvedFilePath) || [])]
    .filter((p) => p !== resolvedFilePath && !p.startsWith("node_modules:") && !ciIsInternalPath(p))
    .sort();
  const incomingPaths = [...(importGraph.reverseEdges.get(resolvedFilePath) || [])]
    .filter((p) => p !== resolvedFilePath && !p.startsWith("node_modules:") && !ciIsInternalPath(p))
    .sort();

  const neighbors = [];
  const seenNeighbors = new Set();
  const pushNeighbor = (direction, nPath) => {
    if (neighbors.length >= SIDE_CHANNEL_LIMITS.maxNeighbors) return;
    const key = `${direction}:${nPath}`;
    if (seenNeighbors.has(key)) return;
    const nInfo = ciReadFileForAnchors(safeRoot, fileCache, nPath);
    if (!nInfo.exists || nInfo.lineCount < 1) return;
    let nLine = 1;
    let nSym = null;
    if (direction === "imported-by") {
      const impLine = ciFindImportLine(nInfo, safeRoot, nPath, resolvedFilePath);
      if (impLine) nLine = impLine;
    } else if (nInfo.content !== null) {
      const nDecls = sgBuildLineDeclarations(nInfo.content.split(/\r?\n/));
      if (nDecls[0]) {
        nLine = nDecls[0].line;
        nSym = nDecls[0].name;
      }
    }
    const nAnchor = ciVerifyAnchor(safeRoot, fileCache, nPath, nLine, nSym);
    if (!nAnchor) return;
    seenNeighbors.add(key);
    neighbors.push({ direction, filePath: nPath, anchor: nAnchor });
  };

  const maxPairs = Math.max(incomingPaths.length, outgoingPaths.length);
  for (let i = 0; i < maxPairs && neighbors.length < SIDE_CHANNEL_LIMITS.maxNeighbors; i++) {
    if (i < incomingPaths.length) pushNeighbor("imported-by", incomingPaths[i]);
    if (i < outgoingPaths.length) pushNeighbor("imports", outgoingPaths[i]);
  }

  const guide =
    studyGuide && Array.isArray(studyGuide.cards)
      ? studyGuide
      : deriveStudyGuide(safeRoot, { checkedAt, usePersistedCache: false });
  const matchedCard = scMatchStudyCard(guide, resolvedFilePath, effectiveSymbol, explicitCardId);
  const studyCard = matchedCard
    ? {
        id: matchedCard.id,
        title: matchedCard.title,
        summary: csSanitizeSnippet(matchedCard.summary, 28) || String(matchedCard.summary || "")
      }
    : null;

  const anchorCandidates = [
    ...extraAnchors,
    { filePath: targetAnchor.filePath, line: targetAnchor.line, symbol: targetAnchor.symbol },
    ...(declarations[0] && declarations[0].line !== targetAnchor.line
      ? [{ filePath: resolvedFilePath, line: declarations[0].line, symbol: declarations[0].name }]
      : []),
    ...(matchedCard?.anchors || [])
      .filter((a) => a && a.filePath === resolvedFilePath)
      .map((a) => ({ filePath: a.filePath, line: a.line, symbol: a.symbol || null })),
    ...neighbors.map((n) => ({ filePath: n.anchor.filePath, line: n.anchor.line, symbol: n.anchor.symbol }))
  ];
  const anchors = sgCollectAnchors(safeRoot, fileCache, anchorCandidates, SIDE_CHANNEL_LIMITS.maxAnchors);

  return {
    resolvedLine: effectiveLine,
    resolvedSymbol: effectiveSymbol,
    targetAnchor,
    facts: {
      role: classifyFileRole(resolvedFilePath).role,
      snippet: scBuildSnippet(targetLines, effectiveLine),
      symbols,
      neighbors,
      hunkSummary: scBuildFileHunkSummary(safeRoot, resolvedFilePath, resolvedCommitHash),
      studyCard,
      anchors
    }
  };
}

/**
 * Pure, read-only scoped-context packer for the private side-channel (Story 16.1, FR-12).
 *
 * Accepts Story 15.4 `explainHandoff` objects, `"ai-reply"` on-click quote requests,
 * string `<filePath>` / `<filePath>:<line>` refs, and `{ kind, path, file, line, subject }`
 * aliases. Validates containment BEFORE any disk or git access, reads `lastAssistantMessage`
 * ONLY when `scopeKind === "ai-reply"` is explicitly requested and no transient `quote` is
 * given, never writes to `.zcode/`, and packs strictly the referenced artifact plus bounded
 * deterministic facts for that artifact.
 *
 * @param {string} workspaceRoot
 * @param {string|object} scopeInput
 * @param {{ checkedAt?: string, studyGuide?: object }} [options]
 * @returns {object}
 */
export function buildSideChannelScope(workspaceRoot, scopeInput, options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt =
    typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const safeRoot = typeof workspaceRoot === "string" && workspaceRoot.trim() ? resolve(workspaceRoot) : null;
  const parsed = scNormalizeScopeInput(scopeInput);

  if (!parsed.valid) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: parsed.reason,
      derivedAt: checkedAt,
      scopedContext: scEmptyContext("file", { title: "Invalid target" })
    };
  }

  if (!safeRoot || !existsSync(safeRoot)) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: "target-not-found",
      derivedAt: checkedAt,
      scopedContext: scEmptyContext(parsed.scopeKind, { title: "Unavailable workspace" })
    };
  }

  // Containment check BEFORE any disk read, git call, or state read
  let resolvedFilePath = null;
  if (parsed.rawFilePath) {
    const resolved = resolveWorkspacePath(safeRoot, parsed.rawFilePath);
    if (!resolved || ciIsInternalPath(resolved.rel)) {
      return {
        ok: false,
        isolated: true,
        scopeFound: false,
        reason: "out-of-workspace",
        derivedAt: checkedAt,
        scopedContext: scEmptyContext(parsed.scopeKind, { title: "Out-of-workspace target" })
      };
    }
    resolvedFilePath = resolved.rel;
  }
  if (parsed.anchorFilePath && parsed.anchorFilePath !== parsed.rawFilePath) {
    const anchorResolved = resolveWorkspacePath(safeRoot, parsed.anchorFilePath);
    if (!anchorResolved || ciIsInternalPath(anchorResolved.rel)) {
      return {
        ok: false,
        isolated: true,
        scopeFound: false,
        reason: "out-of-workspace",
        derivedAt: checkedAt,
        scopedContext: scEmptyContext(parsed.scopeKind, { title: "Out-of-workspace target" })
      };
    }
  }

  const fileCache = new Map();

  // On-click AI-reply quote path (SM-5-compliant user-pulled scope)
  if (parsed.scopeKind === "ai-reply") {
    let quote = null;
    let quoteSource = null;

    if (parsed.rawQuote) {
      quote = parsed.rawQuote.slice(0, SIDE_CHANNEL_LIMITS.maxQuoteChars);
      quoteSource = "transient-context";
    } else if (parsed.useLastAssistantMessage !== false) {
      const persisted = loadPersistedState(safeRoot);
      const rawAssistant =
        typeof persisted?.lastAssistantMessage === "string"
          ? persisted.lastAssistantMessage.replace(/\s+/g, " ").trim()
          : "";
      if (rawAssistant) {
        quote = rawAssistant.slice(0, SIDE_CHANNEL_LIMITS.maxQuoteChars);
        quoteSource = "last-assistant-message";
      }
    }

    if (!quote) {
      return {
        ok: true,
        isolated: true,
        scopeFound: false,
        reason: "no-reply-quote",
        derivedAt: checkedAt,
        scopedContext: scEmptyContext("ai-reply", { title: parsed.title || "Recent AI reply" })
      };
    }

    const quoteAnchors = scExtractRefsFromQuote(safeRoot, fileCache, quote);
    let primaryFile = resolvedFilePath;
    if (primaryFile) {
      const info = ciReadFileForAnchors(safeRoot, fileCache, primaryFile);
      if (!info.exists || info.lineCount < 1) primaryFile = null;
    }
    if (!primaryFile && quoteAnchors.length > 0) {
      primaryFile = quoteAnchors[0].filePath;
    }

    if (primaryFile) {
      const matchedQuoteAnchor = quoteAnchors.find((a) => a.filePath === primaryFile) || null;
      const packed = scPackTargetFacts({
        safeRoot,
        fileCache,
        resolvedFilePath: primaryFile,
        resolvedLine: parsed.line || matchedQuoteAnchor?.line || null,
        resolvedSymbol: parsed.symbol || matchedQuoteAnchor?.symbol || null,
        resolvedCommitHash: null,
        explicitCardId: parsed.cardId,
        extraAnchors: quoteAnchors,
        checkedAt,
        studyGuide: opts.studyGuide
      });
      if (packed) {
        const primaryAnchor = matchedQuoteAnchor || packed.targetAnchor;
        return {
          ok: true,
          isolated: true,
          scopeFound: true,
          reason: null,
          derivedAt: checkedAt,
          scopedContext: {
            schemaVersion: 1,
            scopeKind: "ai-reply",
            artifact: {
              title: parsed.title || "Recent AI reply",
              filePath: primaryFile,
              symbol: packed.resolvedSymbol,
              line: primaryAnchor.line,
              anchor: primaryAnchor,
              commitHash: null,
              subject: null,
              quote,
              quoteSource
            },
            facts: packed.facts
          }
        };
      }
    }

    return {
      ok: true,
      isolated: true,
      scopeFound: true,
      reason: null,
      derivedAt: checkedAt,
      scopedContext: {
        schemaVersion: 1,
        scopeKind: "ai-reply",
        artifact: {
          title: parsed.title || "Recent AI reply",
          filePath: null,
          symbol: parsed.symbol || null,
          line: null,
          anchor: quoteAnchors[0] || null,
          commitHash: null,
          subject: null,
          quote,
          quoteSource
        },
        facts: {
          role: null,
          snippet: null,
          symbols: [],
          neighbors: [],
          hunkSummary: null,
          studyCard: null,
          anchors: quoteAnchors
        }
      }
    };
  }

  // Non-ai-reply code/change scopes: NEVER read lastAssistantMessage
  let resolvedLine = parsed.line;
  let resolvedSymbol = parsed.symbol;
  let resolvedCommitHash = parsed.commitHash;
  let commitSubject = parsed.subject ? csSanitizeSnippet(parsed.subject, 12) : null;
  const hasGit = hasGitMarker(safeRoot);

  if (hasGit && (parsed.scopeKind === "recent-change" || parsed.commitHash)) {
    const timeline = buildChangeTimeline(safeRoot, { maxCommits: 40, sinceDays: 0 });
    const commits = Array.isArray(timeline?.commits) ? timeline.commits : [];
    let matchedCommit = null;
    if (parsed.commitHash) {
      matchedCommit =
        commits.find(
          (c) =>
            c.hash === parsed.commitHash ||
            (parsed.commitHash.length >= 4 && c.hash.startsWith(parsed.commitHash))
        ) || null;
    } else if (resolvedFilePath) {
      matchedCommit =
        commits.find((c) => Array.isArray(c.files) && c.files.includes(resolvedFilePath)) || null;
    } else {
      matchedCommit = commits[0] || null;
    }

    if (matchedCommit) {
      resolvedCommitHash = matchedCommit.hash;
      if (!commitSubject && matchedCommit.subject) {
        commitSubject = csSanitizeSnippet(matchedCommit.subject, 12);
      }
      if (!resolvedFilePath) {
        for (const f of matchedCommit.files || []) {
          if (ciIsInternalPath(f)) continue;
          const res = resolveWorkspacePath(safeRoot, f);
          if (!res || ciIsInternalPath(res.rel)) continue;
          const info = ciReadFileForAnchors(safeRoot, fileCache, res.rel);
          if (info.exists && info.lineCount >= 1) {
            resolvedFilePath = res.rel;
            break;
          }
        }
      }
    } else {
      resolvedCommitHash = null;
      if (!resolvedFilePath) {
        return {
          ok: false,
          isolated: true,
          scopeFound: false,
          reason: "target-not-found",
          derivedAt: checkedAt,
          scopedContext: scEmptyContext(parsed.scopeKind, { title: "Change not found" })
        };
      }
    }
  } else if (!hasGit && parsed.commitHash && !resolvedFilePath) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: "target-not-found",
      derivedAt: checkedAt,
      scopedContext: scEmptyContext(parsed.scopeKind, { title: "Change not found" })
    };
  }

  if (!resolvedFilePath && resolvedSymbol) {
    const symMatch = csResolveSymbolAcrossRepo(safeRoot, fileCache, resolvedSymbol);
    if (!symMatch) {
      return {
        ok: false,
        isolated: true,
        scopeFound: false,
        reason: "target-not-found",
        derivedAt: checkedAt,
        scopedContext: scEmptyContext(parsed.scopeKind, { title: resolvedSymbol, symbol: resolvedSymbol })
      };
    }
    resolvedFilePath = symMatch.filePath;
    if (!resolvedLine) resolvedLine = symMatch.line;
  }

  if (!resolvedFilePath) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: "target-not-found",
      derivedAt: checkedAt,
      scopedContext: scEmptyContext(parsed.scopeKind, { title: "Target not found" })
    };
  }

  const targetInfo = ciReadFileForAnchors(safeRoot, fileCache, resolvedFilePath);
  if (!targetInfo.exists || targetInfo.content === null || targetInfo.lineCount < 1) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: "target-not-found",
      derivedAt: checkedAt,
      scopedContext: scEmptyContext(parsed.scopeKind, { title: basename(resolvedFilePath) })
    };
  }

  if (resolvedSymbol) {
    const targetLines = targetInfo.content.split(/\r?\n/);
    const symLine = csFindSymbolLineInLines(targetLines, resolvedSymbol);
    if (!symLine && parsed.scopeKind === "symbol") {
      return {
        ok: false,
        isolated: true,
        scopeFound: false,
        reason: "target-not-found",
        derivedAt: checkedAt,
        scopedContext: scEmptyContext(parsed.scopeKind, {
          title: resolvedSymbol,
          filePath: resolvedFilePath,
          symbol: resolvedSymbol
        })
      };
    }
    if (symLine && !resolvedLine) resolvedLine = symLine;
  }

  const packed = scPackTargetFacts({
    safeRoot,
    fileCache,
    resolvedFilePath,
    resolvedLine,
    resolvedSymbol,
    resolvedCommitHash,
    explicitCardId: parsed.cardId,
    checkedAt,
    studyGuide: opts.studyGuide
  });

  if (!packed) {
    return {
      ok: false,
      isolated: true,
      scopeFound: false,
      reason: "target-not-found",
      derivedAt: checkedAt,
      scopedContext: scEmptyContext(parsed.scopeKind, { title: basename(resolvedFilePath) })
    };
  }

  const shortFile = basename(resolvedFilePath);
  const title =
    parsed.title ||
    (packed.resolvedSymbol && packed.resolvedSymbol !== shortFile
      ? `${packed.resolvedSymbol} (${shortFile})`
      : resolvedFilePath);

  return {
    ok: true,
    isolated: true,
    scopeFound: true,
    reason: null,
    derivedAt: checkedAt,
    scopedContext: {
      schemaVersion: 1,
      scopeKind: parsed.scopeKind,
      artifact: {
        title,
        filePath: resolvedFilePath,
        symbol: packed.resolvedSymbol,
        line: packed.resolvedLine,
        anchor: packed.targetAnchor,
        commitHash: resolvedCommitHash || null,
        subject: commitSubject || null,
        quote: null,
        quoteSource: null
      },
      facts: packed.facts
    }
  };
}

function scCollectIdentifierTokens(scopedContext) {
  const artifact = scopedContext?.artifact || {};
  const facts = scopedContext?.facts || {};
  const tokens = [
    artifact.filePath,
    artifact.filePath ? basename(artifact.filePath) : null,
    artifact.symbol,
    ...(Array.isArray(facts.symbols) ? facts.symbols : []),
    ...(Array.isArray(facts.neighbors)
      ? facts.neighbors.flatMap((n) => [n?.filePath, n?.filePath ? basename(n.filePath) : null])
      : []),
    ...(Array.isArray(facts.anchors)
      ? facts.anchors.flatMap((a) => [a?.filePath, a?.filePath ? basename(a.filePath) : null, a?.symbol])
      : [])
  ];
  return tokens.filter((t) => typeof t === "string" && t.trim());
}

function scNormalizeQuestion(rawQuestion) {
  if (typeof rawQuestion !== "string") return "";
  return rawQuestion.trim().slice(0, SIDE_CHANNEL_LIMITS.maxQuestionChars);
}

function scBuildFactsSummary(scopedContext) {
  const { scopeKind, artifact, facts } = scopedContext;
  const rolePhrase = artifact.filePath ? csPlainRolePhrase(artifact.filePath) : "this area";
  const parts = [];

  if (scopeKind === "ai-reply") {
    if (artifact.anchor) {
      parts.push(`The selected reply points to ${artifact.anchor.ref} (${rolePhrase}).`);
    } else {
      parts.push("The selected reply stays inside this private drawer with no local file path.");
    }
  } else if (artifact.anchor) {
    const label = artifact.symbol ? `${artifact.symbol} at ${artifact.anchor.ref}` : artifact.anchor.ref;
    parts.push(`${label} handles ${rolePhrase}.`);
  }

  if (artifact.subject) {
    parts.push(`Latest recorded change: "${artifact.subject}".`);
  }
  if (facts.studyCard?.title) {
    parts.push(`Matches guide pattern ${facts.studyCard.title}.`);
  }
  if (Array.isArray(facts.symbols) && facts.symbols.length > 0) {
    parts.push(`Key symbols here: ${facts.symbols.slice(0, 4).join(", ")}.`);
  }
  const importsList = (facts.neighbors || []).filter((n) => n.direction === "imports").map((n) => basename(n.filePath));
  const callersList = (facts.neighbors || []).filter((n) => n.direction === "imported-by").map((n) => basename(n.filePath));
  if (importsList.length > 0) {
    parts.push(`Imports ${importsList.slice(0, 3).join(", ")}.`);
  }
  if (callersList.length > 0) {
    parts.push(`Used by ${callersList.slice(0, 3).join(", ")}.`);
  }

  return parts.join(" ").slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars);
}

function scBuildDeterministicAnswerText(question, scopedContext, factsSummary) {
  const { scopeKind, artifact, facts } = scopedContext;
  const isWhy = /\b(why|need|needed|purpose|exist|reason)\b/i.test(question);
  const isWalkthrough = /\b(walk|line|step|how|flow|order)\b/i.test(question);
  const parts = [];

  if (scopeKind === "ai-reply") {
    if (artifact.anchor) {
      parts.push(`The reply mentions ${artifact.anchor.ref}, which runs ${csPlainRolePhrase(artifact.filePath)}.`);
    } else {
      parts.push("This answer covers only the reply quote you clicked.");
    }
  } else if (isWhy) {
    const label = artifact.symbol ? `${artifact.symbol} in ${artifact.filePath}` : artifact.filePath;
    parts.push(`${label} provides ${csPlainRolePhrase(artifact.filePath)}.`);
    if (facts.studyCard?.summary) {
      parts.push(csEnsureSentenceEnding(csSanitizeSnippet(facts.studyCard.summary, 20)));
    }
    const callers = (facts.neighbors || []).filter((n) => n.direction === "imported-by").map((n) => n.filePath);
    if (callers.length > 0) {
      parts.push(`Other files rely on it: ${callers.slice(0, 2).join(", ")}.`);
    }
  } else if (isWalkthrough) {
    if (facts.snippet && artifact.filePath) {
      parts.push(
        `Inspecting ${artifact.filePath} lines ${facts.snippet.startLine}-${facts.snippet.endLine}.`
      );
    }
    if (Array.isArray(facts.symbols) && facts.symbols.length > 0) {
      parts.push(`Defined items in order: ${facts.symbols.slice(0, 5).join(", ")}.`);
    }
    const importsList = (facts.neighbors || []).filter((n) => n.direction === "imports").map((n) => n.filePath);
    if (importsList.length > 0) {
      parts.push(`Calls into ${importsList.slice(0, 2).join(", ")}.`);
    }
  } else {
    parts.push(factsSummary);
  }

  const combined = parts.filter(Boolean).join(" ").trim() || factsSummary;
  return combined.slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars);
}

/**
 * Pure, offline, deterministic side-channel answer builder (Story 16.1, OQ-5).
 *
 * Always produces C3-clean plain facts and disk-verified anchors with zero network
 * calls and zero `.zcode/` writes. Supports `mode: "ask"` and `mode: "resolve-scope"`.
 *
 * @param {string} workspaceRoot
 * @param {{ mode?: "ask"|"resolve-scope", question?: string, scope?: string|object }} [request]
 * @param {{ checkedAt?: string, studyGuide?: object }} [options]
 * @returns {object}
 */
export function buildDeterministicSideChannelAnswer(workspaceRoot, request = {}, options = {}) {
  const req = request && typeof request === "object" && !Array.isArray(request) ? request : {};
  const opts = options && typeof options === "object" ? options : {};
  const checkedAt =
    typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
  const mode = req.mode === "resolve-scope" ? "resolve-scope" : "ask";
  const question = scNormalizeQuestion(req.question);
  const envKey = process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY;
  const aiKeyConfigured = Boolean(envKey && String(envKey).trim()) || typeof opts.transport === "function";

  const scopeResult = buildSideChannelScope(workspaceRoot, req.scope, {
    checkedAt,
    studyGuide: opts.studyGuide
  });

  if (!scopeResult.ok) {
    const failureText =
      scopeResult.reason === "out-of-workspace"
        ? "This target points outside the active project directory."
        : scopeResult.reason === "invalid-scope"
        ? "Select a valid file, symbol, change, or reply item to inspect."
        : "This item could not be found in the current project.";
    return {
      schemaVersion: 1,
      ok: false,
      isolated: true,
      mode,
      transport: SIDE_CHANNEL_TRANSPORT_ID,
      reason: scopeResult.reason,
      scopeFound: false,
      question,
      starterChips: [...SIDE_CHANNEL_STARTER_CHIPS],
      scopedContext: scopeResult.scopedContext,
      answer: {
        text: failureText,
        factsSummary: failureText,
        anchors: []
      },
      anchors: [],
      aiKeyConfigured,
      aiUsed: false,
      aiFallback: false,
      aiFallbackReason: null,
      timedOut: false,
      retryable: false,
      statusNotice: failureText,
      derivedAt: checkedAt
    };
  }

  if (scopeResult.reason === "no-reply-quote" || !scopeResult.scopeFound) {
    const emptyReplyText = "No recent AI reply is available yet for this session.";
    return {
      schemaVersion: 1,
      ok: true,
      isolated: true,
      mode,
      transport: SIDE_CHANNEL_TRANSPORT_ID,
      reason: "no-reply-quote",
      scopeFound: false,
      question,
      starterChips: [...SIDE_CHANNEL_STARTER_CHIPS],
      scopedContext: scopeResult.scopedContext,
      answer: {
        text: emptyReplyText,
        factsSummary: emptyReplyText,
        anchors: []
      },
      anchors: [],
      aiKeyConfigured,
      aiUsed: false,
      aiFallback: false,
      aiFallbackReason: null,
      timedOut: false,
      retryable: false,
      statusNotice: emptyReplyText,
      derivedAt: checkedAt
    };
  }

  if (mode === "ask" && !question) {
    const promptMsg = "Type a question or pick a starter prompt to ask about this item.";
    return {
      schemaVersion: 1,
      ok: false,
      isolated: true,
      mode,
      transport: SIDE_CHANNEL_TRANSPORT_ID,
      reason: "empty-question",
      scopeFound: true,
      question: "",
      starterChips: [...SIDE_CHANNEL_STARTER_CHIPS],
      scopedContext: scopeResult.scopedContext,
      answer: {
        text: promptMsg,
        factsSummary: scBuildFactsSummary(scopeResult.scopedContext),
        anchors: []
      },
      anchors: [],
      aiKeyConfigured,
      aiUsed: false,
      aiFallback: false,
      aiFallbackReason: null,
      timedOut: false,
      retryable: false,
      statusNotice: promptMsg,
      derivedAt: checkedAt
    };
  }

  const anchors = Array.isArray(scopeResult.scopedContext.facts?.anchors)
    ? scopeResult.scopedContext.facts.anchors
    : [];
  const factsSummary = scBuildFactsSummary(scopeResult.scopedContext);
  const answerText =
    mode === "resolve-scope"
      ? factsSummary
      : scBuildDeterministicAnswerText(question, scopeResult.scopedContext, factsSummary);

  return {
    schemaVersion: 1,
    ok: true,
    isolated: true,
    mode,
    transport: SIDE_CHANNEL_TRANSPORT_ID,
    reason: null,
    scopeFound: true,
    question,
    starterChips: [...SIDE_CHANNEL_STARTER_CHIPS],
    scopedContext: scopeResult.scopedContext,
    answer: {
      text: answerText,
      factsSummary,
      anchors
    },
    anchors,
    aiKeyConfigured,
    aiUsed: false,
    aiFallback: false,
    aiFallbackReason: null,
    timedOut: false,
    retryable: false,
    statusNotice: !aiKeyConfigured && mode === "ask" ? SIDE_CHANNEL_NO_KEY_NOTICE : null,
    derivedAt: checkedAt
  };
}

function scExtractModelAnswerText(rawPayload) {
  if (typeof rawPayload === "string") {
    const trimmed = rawPayload.trim();
    return trimmed || null;
  }
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  if (typeof rawPayload.answer === "string" && rawPayload.answer.trim()) {
    return rawPayload.answer.trim();
  }
  if (typeof rawPayload.text === "string" && rawPayload.text.trim()) {
    return rawPayload.text.trim();
  }
  const choiceContent = rawPayload?.choices?.[0]?.message?.content;
  if (typeof choiceContent === "string" && choiceContent.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(choiceContent);
    } catch {
      return null;
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      if (typeof parsed.answer === "string" && parsed.answer.trim()) return parsed.answer.trim();
      if (typeof parsed.text === "string" && parsed.text.trim()) return parsed.text.trim();
    }
  }
  return null;
}

async function scInvokeIsolatedTransport(deterministic, request, options) {
  const rawTimeout = request?.timeoutMs ?? options?.timeoutMs;
  const timeoutMs =
    Number.isFinite(Number(rawTimeout)) && Number(rawTimeout) > 0
      ? Math.max(1, Math.min(Math.floor(Number(rawTimeout)), SIDE_CHANNEL_LIMITS.aiTimeoutMs))
      : SIDE_CHANNEL_LIMITS.aiTimeoutMs;

  const isolatedPayload = {
    question: deterministic.question,
    scopedContext: deterministic.scopedContext
  };
  const identifierTokens = scCollectIdentifierTokens(deterministic.scopedContext);

  const validateCandidate = (rawText) => {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { ok: false, reason: "invalid-response", timedOut: false, text: null };
    }
    const cleaned = rawText.replace(/\s+/g, " ").trim().slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars);
    if (csHasC3Violation(cleaned, identifierTokens)) {
      return { ok: false, reason: "policy-rejected", timedOut: false, text: null };
    }
    return { ok: true, reason: null, timedOut: false, text: cleaned };
  };

  if (typeof options?.transport === "function") {
    const controller = new AbortController();
    let timer = null;
    let didTimeout = false;
    try {
      const response = await Promise.race([
        Promise.resolve(options.transport(isolatedPayload, { timeoutMs, signal: controller.signal })),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            didTimeout = true;
            controller.abort(new Error("Side-channel transport timed out"));
            reject(new Error("Side-channel transport timed out"));
          }, timeoutMs);
        })
      ]);
      const candidate = scExtractModelAnswerText(response);
      return validateCandidate(candidate);
    } catch (err) {
      const isTimeout =
        didTimeout ||
        err?.name === "TimeoutError" ||
        err?.name === "AbortError" ||
        /timeout|aborted/i.test(String(err?.message || ""));
      return {
        ok: false,
        reason: isTimeout ? "timeout" : "network-error",
        timedOut: isTimeout,
        text: null
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const apiKey = process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return { ok: false, reason: null, timedOut: false, text: null };
  }

  const baseUrl = String(
    options?.baseUrl || process.env.VIBE_DEBRIEF_OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const model = String(options?.model || process.env.VIBE_DEBRIEF_MODEL || "gemini-2.5-flash");

  const sysPrompt = [
    "Answer the user's question about ONLY the scoped artifact and facts provided.",
    "Write short, plain active sentences. Keep real file paths and symbol names exact.",
    "Never use jargon like STE-80, Rungs, Decoder, Debrief, FlowDiff, ELI5, or Diff.",
    'Return strict JSON: { "answer": "..." }'
  ].join("\n");

  const controller = new AbortController();
  let timer = null;
  let didTimeout = false;
  let res;
  try {
    timer = setTimeout(() => {
      didTimeout = true;
      controller.abort(new Error("Side-channel request timed out"));
    }, timeoutMs);

    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: sysPrompt },
          { role: "user", content: JSON.stringify(isolatedPayload) }
        ],
        temperature: 0.2
      }),
      signal: controller.signal
    });
  } catch (err) {
    const isTimeout =
      didTimeout ||
      err?.name === "TimeoutError" ||
      err?.name === "AbortError" ||
      /timeout|aborted/i.test(String(err?.message || ""));
    return {
      ok: false,
      reason: isTimeout ? "timeout" : "network-error",
      timedOut: isTimeout,
      text: null
    };
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res || !res.ok) {
    return { ok: false, reason: "http-error", timedOut: false, text: null };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: "invalid-response", timedOut: false, text: null };
  }

  const candidate = scExtractModelAnswerText(data);
  return validateCandidate(candidate);
}

export function normalizeSideChannelHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const question =
      typeof item.question === "string"
        ? item.question.replace(/\s+/g, " ").trim().slice(0, SIDE_CHANNEL_LIMITS.maxQuestionChars)
        : "";
    if (!question) continue;

    const answer =
      typeof item.answer === "string"
        ? item.answer.trim().slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars)
        : "";
    const factsSummary =
      typeof item.factsSummary === "string"
        ? item.factsSummary.trim().slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars)
        : "";
    if (!answer && !factsSummary) continue;

    const rawScope =
      item.scope && typeof item.scope === "object" && !Array.isArray(item.scope) ? item.scope : {};
    const rawKind = scStrOrNull(rawScope.scopeKind);
    const scopeKind = rawKind && SIDE_CHANNEL_SCOPE_KINDS.includes(rawKind) ? rawKind : "file";
    const filePath = scStrOrNull(rawScope.filePath);
    const symbol = scStrOrNull(rawScope.symbol);
    const line =
      typeof rawScope.line === "number" && Number.isSafeInteger(rawScope.line) && rawScope.line >= 1
        ? rawScope.line
        : null;
    const anchorRef =
      scStrOrNull(rawScope.anchorRef) || (filePath && line ? `${filePath}:${line}` : null);
    const title = scStrOrNull(rawScope.title);
    const commitHash = scStrOrNull(rawScope.commitHash);
    const subject = scStrOrNull(rawScope.subject);
    const quote =
      scopeKind === "ai-reply" && typeof rawScope.quote === "string" && rawScope.quote.trim()
        ? rawScope.quote.replace(/\s+/g, " ").trim().slice(0, SIDE_CHANNEL_LIMITS.maxQuoteChars)
        : null;
    const quoteSource = quote ? scStrOrNull(rawScope.quoteSource) : null;

    const anchors = [];
    const seenRefs = new Set();
    for (const a of Array.isArray(item.anchors) ? item.anchors : []) {
      if (anchors.length >= SIDE_CHANNEL_LIMITS.maxAnchors) break;
      let aFile = null;
      let aLine = null;
      let aSym = null;
      let aRef = null;
      if (typeof a === "string") {
        const parsed = csParseAnchorRef(a);
        if (parsed && parsed.filePath) {
          aFile = parsed.filePath;
          aLine = parsed.line || 1;
          aRef = `${aFile}:${aLine}`;
        }
      } else if (a && typeof a === "object" && !Array.isArray(a)) {
        aFile = scStrOrNull(a.filePath);
        aLine =
          typeof a.line === "number" && Number.isSafeInteger(a.line) && a.line >= 1 ? a.line : 1;
        aSym = scStrOrNull(a.symbol);
        aRef = scStrOrNull(a.ref) || (aFile ? `${aFile}:${aLine}` : null);
      }
      if (!aFile || !aRef || seenRefs.has(aRef)) continue;
      seenRefs.add(aRef);
      anchors.push(aSym ? { filePath: aFile, line: aLine, ref: aRef, symbol: aSym } : { filePath: aFile, line: aLine, ref: aRef });
    }

    const aiUsed = Boolean(item.aiUsed);
    const aiKeyConfigured = Boolean(item.aiKeyConfigured);
    const rawSourceKind = scStrOrNull(item.sourceKind);
    const sourceKind =
      rawSourceKind && ["ai", "local-facts", "timeout", "error"].includes(rawSourceKind)
        ? rawSourceKind
        : aiUsed
          ? "ai"
          : "local-facts";
    const id = scStrOrNull(item.id)?.slice(0, 128) || `sc-${out.length + 1}`;
    const createdAt = normalizeIsoTimestamp(item.createdAt) || new Date(0).toISOString();

    out.push({
      id,
      createdAt,
      question,
      answer,
      factsSummary,
      anchors,
      scope: {
        scopeKind,
        title,
        filePath,
        symbol,
        line,
        anchorRef,
        commitHash,
        subject,
        quote,
        quoteSource
      },
      aiUsed,
      aiKeyConfigured,
      sourceKind
    });
    if (out.length >= STATE_COLLECTION_LIMITS.sideChannelHistory) break;
  }
  return out;
}

export function listSideChannelHistory(workspaceRoot) {
  const state = loadPersistedState(workspaceRoot);
  return normalizeSideChannelHistory(state.sideChannelHistory);
}

export function recordSideChannelHistoryEntry(workspaceRoot, explainResult, options = {}) {
  if (!explainResult || typeof explainResult !== "object" || Array.isArray(explainResult)) {
    return listSideChannelHistory(workspaceRoot);
  }
  const opts = options && typeof options === "object" ? options : {};
  const question = scNormalizeQuestion(explainResult.question);
  const answerText =
    typeof explainResult.answer?.text === "string"
      ? explainResult.answer.text.trim().slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars)
      : "";
  const factsSummary =
    typeof explainResult.answer?.factsSummary === "string"
      ? explainResult.answer.factsSummary.trim().slice(0, SIDE_CHANNEL_LIMITS.maxAnswerChars)
      : "";
  if (!question || (!answerText && !factsSummary)) {
    return listSideChannelHistory(workspaceRoot);
  }

  const sc =
    explainResult.scopedContext && typeof explainResult.scopedContext === "object"
      ? explainResult.scopedContext
      : {};
  const art = sc.artifact && typeof sc.artifact === "object" ? sc.artifact : {};
  const scopeKind = SIDE_CHANNEL_SCOPE_KINDS.includes(sc.scopeKind) ? sc.scopeKind : "file";
  const line =
    typeof art.line === "number" && Number.isSafeInteger(art.line) && art.line >= 1 ? art.line : null;
  const anchorRef =
    scStrOrNull(art.anchor?.ref) || (art.filePath && line ? `${art.filePath}:${line}` : null);
  const quote =
    scopeKind === "ai-reply" && typeof art.quote === "string" && art.quote.trim()
      ? art.quote.replace(/\s+/g, " ").trim().slice(0, SIDE_CHANNEL_LIMITS.maxQuoteChars)
      : null;
  const quoteSource = quote ? scStrOrNull(art.quoteSource) : null;
  const sourceKind = explainResult.timedOut
    ? "timeout"
    : explainResult.aiFallback || explainResult.ok === false
      ? "error"
      : explainResult.aiUsed
        ? "ai"
        : "local-facts";
  const createdAt =
    normalizeIsoTimestamp(opts.createdAt || explainResult.derivedAt) || new Date().toISOString();
  const id =
    scStrOrNull(opts.id) ||
    `sc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const normalized = normalizeSideChannelHistory([
    {
      id,
      createdAt,
      question,
      answer: answerText,
      factsSummary,
      anchors: Array.isArray(explainResult.anchors)
        ? explainResult.anchors
        : Array.isArray(explainResult.answer?.anchors)
          ? explainResult.answer.anchors
          : [],
      scope: {
        scopeKind,
        title: scStrOrNull(art.title),
        filePath: scStrOrNull(art.filePath),
        symbol: scStrOrNull(art.symbol),
        line,
        anchorRef,
        commitHash: scStrOrNull(art.commitHash),
        subject: scStrOrNull(art.subject),
        quote,
        quoteSource
      },
      aiUsed: Boolean(explainResult.aiUsed),
      aiKeyConfigured: Boolean(explainResult.aiKeyConfigured),
      sourceKind
    }
  ]);
  if (normalized.length === 0) {
    return listSideChannelHistory(workspaceRoot);
  }

  const current = loadPersistedState(workspaceRoot);
  const existing = normalizeSideChannelHistory(current.sideChannelHistory);
  const saved = savePersistedState(
    workspaceRoot,
    { sideChannelHistory: [normalized[0], ...existing] },
    opts
  );
  return saved.sideChannelHistory;
}

/**
 * Isolated side-channel Q&A entry point (Story 16.1, Story 16.3, FR-12, FR-13, C6, OQ-5).
 *
 * Sends strictly `{ question, scopedContext }` over an injectable `options.transport`
 * or gated server-side env-key synthesis (`15,000ms` timeout cap) with zero main-thread
 * context bleed, immutable disk-verified anchors, and clean deterministic fallback
 * preserving `question` on timeout, error, or missing key. Supports `mode: "history"`
 * (strictly read-only) and `persistHistory: true` on `mode: "ask"` via atomic
 * `savePersistedState` (`STATE_COLLECTION_LIMITS.sideChannelHistory = 15`).
 *
 * @param {string} workspaceRoot
 * @param {{ mode?: "ask"|"resolve-scope"|"history", question?: string, scope?: string|object, timeoutMs?: number, persistHistory?: boolean }} [request]
 * @param {{ checkedAt?: string, studyGuide?: object, timeoutMs?: number, baseUrl?: string, model?: string, transport?: Function, persistHistory?: boolean }} [options]
 * @returns {Promise<object>}
 */
export async function answerSideChannelQuestion(workspaceRoot, request = {}, options = {}) {
  const req = request && typeof request === "object" && !Array.isArray(request) ? request : {};
  const opts = options && typeof options === "object" ? options : {};
  if (req.mode === "history") {
    const checkedAt =
      typeof opts.checkedAt === "string" && opts.checkedAt ? opts.checkedAt : new Date().toISOString();
    return {
      schemaVersion: 1,
      ok: true,
      isolated: true,
      mode: "history",
      transport: SIDE_CHANNEL_TRANSPORT_ID,
      history: listSideChannelHistory(workspaceRoot),
      derivedAt: checkedAt
    };
  }

  const deterministic = buildDeterministicSideChannelAnswer(workspaceRoot, req, opts);
  if (!deterministic.ok || !deterministic.scopeFound || deterministic.mode !== "ask") {
    return deterministic;
  }

  const aiResult = await scInvokeIsolatedTransport(deterministic, req, opts);
  let finalResult;
  if (!aiResult.ok) {
    if (aiResult.reason) {
      finalResult = {
        ...deterministic,
        aiKeyConfigured: true,
        aiUsed: false,
        aiFallback: true,
        aiFallbackReason: aiResult.reason,
        timedOut: Boolean(aiResult.timedOut),
        retryable: true,
        statusNotice: aiResult.timedOut ? SIDE_CHANNEL_TIMEOUT_NOTICE : SIDE_CHANNEL_FALLBACK_NOTICE
      };
    } else {
      finalResult = deterministic;
    }
  } else {
    finalResult = {
      ...deterministic,
      answer: {
        text: aiResult.text,
        factsSummary: deterministic.answer.factsSummary,
        anchors: deterministic.anchors
      },
      aiKeyConfigured: true,
      aiUsed: true,
      aiFallback: false,
      aiFallbackReason: null,
      timedOut: false,
      retryable: false,
      statusNotice: null
    };
  }

  const shouldPersist = opts.persistHistory === true || req.persistHistory === true;
  if (shouldPersist && finalResult.ok === true && finalResult.scopeFound !== false) {
    const history = recordSideChannelHistoryEntry(workspaceRoot, finalResult, opts);
    return {
      ...finalResult,
      history
    };
  }

  return finalResult;
}

export function buildFullPanelState(workspaceRoot, options = {}) {
  const state = loadPersistedState(workspaceRoot);
  const memInfo = listZCodeMemories(workspaceRoot);
  const cheapestModels = discoverCheapestEnabledModels();
  const availableModels = cheapestModels.slice(0, 8);
  const geminiModels = cheapestModels.filter((m) => /gemini/i.test(m.modelId || m.id));
  const recommendedGeminiModel =
    geminiModels[0]?.id || cheapestModels[0]?.id || "new-provider/gemini-3.8-flash";
  const preferredModel = String(state.preferredModel || "auto-cheapest").trim() || "auto-cheapest";
  const recommendedModel =
    preferredModel !== "auto-cheapest"
      ? preferredModel
      : cheapestModels[0]?.id || "active-session";
  const installedVisualPlugins = discoverInstalledVisualPlugins(workspaceRoot);
  const currentDebrief = ensureDebriefEnriched(
    state.currentDebrief || createWelcomeDebrief(basename(workspaceRoot), state.activePersona),
    state
  );
  const rawHistory = (state.history || []).slice(0, 15).map((h) => ensureDebriefEnriched(h, state));

  const allDebriefs = [currentDebrief, ...rawHistory];
  const batchCheckedAt = new Date().toISOString();

  // Determine which debriefs have locks or need unlocked status
  const planList = allDebriefs.map((d) => {
    if (d.freshness && typeof d.freshness === "object" && typeof d.freshness.lock === "string") {
      return { type: "lock", lock: d.freshness };
    }
    const watchedPaths = collectWatchablePaths(workspaceRoot, d?.touchedFiles);
    if (watchedPaths.length === 0) {
      return { type: "empty" };
    }
    return { type: "unlocked" };
  });

  const locksToAssess = [];
  const assessIndices = [];
  planList.forEach((item, idx) => {
    if (item.type === "lock") {
      locksToAssess.push(item.lock);
      assessIndices.push(idx);
    } else if (item.type === "empty") {
      locksToAssess.push({ lock: "empty", headSha: null, files: {}, lockedAt: null });
      assessIndices.push(idx);
    }
  });

  const { results: assessedResults, headSha: assessedHeadSha } = assessFreshnessLocks(
    workspaceRoot,
    locksToAssess,
    { checkedAt: batchCheckedAt }
  );
  const batchHeadSha = assessedHeadSha || null;

  const assessedSurfaces = new Array(allDebriefs.length);
  assessIndices.forEach((surfaceIdx, i) => {
    assessedSurfaces[surfaceIdx] = assessedResults[i];
  });

  planList.forEach((item, idx) => {
    if (item.type === "unlocked") {
      assessedSurfaces[idx] = {
        lock: null,
        headSha: null,
        files: {},
        lockedAt: null,
        status: "degraded",
        stale: true,
        currentLock: null,
        currentHeadSha: null,
        headChanged: false,
        changed: [],
        unchanged: [],
        checkedAt: batchCheckedAt,
        reason: "unlocked"
      };
    }
  });

  const currentDebriefFreshness = assessedSurfaces[0];
  const historyFreshness = assessedSurfaces.slice(1);

  currentDebrief.freshness = currentDebriefFreshness;
  rawHistory.forEach((h, i) => {
    h.freshness = historyFreshness[i];
  });

  const freshness = {
    status: currentDebriefFreshness.status,
    stale: currentDebriefFreshness.stale,
    checkedAt: batchCheckedAt,
    headSha: batchHeadSha,
    surfaces: {
      currentDebrief: currentDebriefFreshness,
      history: historyFreshness
    }
  };

  const projectName = state.projectName || basename(workspaceRoot);
  const repoOverview = deriveRepoOverview(workspaceRoot, {
    projectName,
    checkedAt: batchCheckedAt,
    panelFreshness: freshness
  });
  const opts = options && typeof options === "object" ? options : {};
  const rhythm = normalizeRhythmState(state.rhythm);
  const resumeRecap = normalizeResumeRecap(state.resumeRecap);
  const changeInspector = deriveChangeInspector(workspaceRoot, {
    checkedAt: batchCheckedAt,
    panelFreshness: freshness
  });
  const rawStudyGuide = opts.includeStudyGuide === false
    ? (state.studyGuide || null)
    : deriveStudyGuide(workspaceRoot, {
        checkedAt: batchCheckedAt,
        panelFreshness: freshness,
        forceRefresh: opts.studyGuideRefresh === true
      });
  const mutedStudyConcepts = normalizeMutedStudyConcepts(state.mutedStudyConcepts);
  const studyGuide =
    rawStudyGuide && typeof rawStudyGuide === "object"
      ? { ...rawStudyGuide, mutedConceptIds: [...mutedStudyConcepts] }
      : null;

  return {
    projectName,
    workspaceRoot,
    activePersona: state.activePersona || "vibe-mentor",
    ste100Enabled: state.ste100Enabled !== false,
    language: String(state.language || "en").trim() || "en",
    preferredModel,
    themePreference: ["auto", "dark", "light"].includes(state.themePreference)
      ? state.themePreference
      : "auto",
    turnCount: state.turnCount || 0,
    personas: PERSONAS,
    recommendedGeminiModel,
    lightweightGeminiModels: availableModels,
    recommendedModel,
    availableModels,
    installedVisualPlugins,
    lastSessionAt: normalizeIsoTimestamp(state.lastSessionAt),
    rhythm,
    freshness,
    repoOverview,
    changeInspector,
    studyGuide,
    mutedStudyConcepts,
    resumeRecap,
    currentDebrief,
    plainTextScript: buildPlainTextScript(currentDebrief.explainerScenes || []),
    history: rawHistory,
    confirmedLessons: state.confirmedLessons || [],
    zcodeMemory: memInfo,
    updatedAt: state.updatedAt
  };
}
