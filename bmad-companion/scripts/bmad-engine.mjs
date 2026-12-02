import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import {
  buildSynthesisSkillConstraint,
  discoverModuleCatalog,
  isUpstreamSkillInstallPath,
  mapToInstalledSkill,
  resolveInstalledCommand,
  sanitizeV7Text,
  v7ProfileForSkill
} from "./v7-catalog.mjs";

import {
  detectDraftDocs,
  detectWorkspaceDiagnostics,
  probeUvAvailabilitySyncHint,
  resolveAuthorizedRoots,
  resolveBmadConfig,
  resolveBmadRoots,
  withWorkspaceMutationLock
} from "./v7-workspace.mjs";

import {
  discoverV7Containers,
  matchLeafForEntry,
  matchPlanForEntry,
  parseCodeReviewBlock,
  parseTypedFrontmatter,
  parseV7TicketsToml,
  partitionEpicFiles,
  reconcileV7PlanFrontmatter,
  resolveDependencyGraph,
  sortStoriesByDependencies,
  statusToLifecycleState
} from "./v7-tree.mjs";

export {
  parseCodeReviewBlock,
  sortStoriesByDependencies,
  statusToLifecycleState
} from "./v7-tree.mjs";

export {
  BMAD_SCRIPT_REGISTRY,
  detectDraftDocs,
  detectWorkspaceDiagnostics,
  probeUvAvailability,
  probeUvAvailabilitySyncHint,
  resetUvProbeCache,
  resolveAuthorizedRoots,
  resolveBmadConfig,
  resolveBmadRoots,
  runBmadScriptAction,
  setActiveInitiative,
  withWorkspaceMutationLock
} from "./v7-workspace.mjs";

export {
  buildSynthesisSkillConstraint,
  discoverModuleCatalog,
  discoverSkillRoots,
  isUpstreamSkillInstallPath,
  mapToInstalledSkill,
  parseTomlDocument,
  refreshKnowledgeDigest,
  resetKnowledgeCache,
  resolveInstalledCommand,
  sanitizeV7Text,
  V7_SKILL_PROFILES,
  V7_SUCCESSORS
} from "./v7-catalog.mjs";

export const BMAD_PHASES = [
  {
    id: "1-analysis",
    order: 1,
    name: "Phase 1 · Analysis & Ideation",
    shortName: "1. Analysis",
    description: "Explore the problem space, validate product concepts, research domain constraints, and establish repository agent instructions.",
    keySkills: ["bmad-product-brief", "bmad-brainstorming", "bmad-prfaq", "bmad-deep-recon", "bmad-forge-idea", "bmad-project-context"]
  },
  {
    id: "2-planning",
    order: 2,
    name: "Phase 2 · Planning & UX Design",
    shortName: "2. Planning & UX",
    description: "Define functional & non-functional requirements in a PRD or Spec, and capture visual design (DESIGN.md) and interaction flows (EXPERIENCE.md).",
    keySkills: ["bmad-prd", "bmad-ux", "bmad-spec", "bmad-correct-course"]
  },
  {
    id: "3-solutioning",
    order: 3,
    name: "Phase 3 · Solutioning & Architecture",
    shortName: "3. Solutioning",
    description: "Record technical architecture decisions, decompose requirements into epics and stories with acceptance criteria, and run sprint readiness gates.",
    keySkills: ["bmad-architecture", "bmad-create-epics-and-stories", "bmad-sprint-planning", "bmad-testarch-test-design", "bmad-testarch-framework", "bmad-testarch-ci"]
  },
  {
    id: "4-implementation",
    order: 4,
    name: "Phase 4 · Implementation, QA & Ship",
    shortName: "4. Implementation",
    description: "Execute story builds with red-green-refactor discipline, run multi-lens code reviews, automate E2E/ATDD tests, and capture epic retrospectives.",
    keySkills: ["bmad-build", "bmad-code-review", "bmad-walkthrough", "bmad-qa-generate-e2e-tests", "bmad-retrospective", "bmad-testarch-atdd", "bmad-testarch-automate", "bmad-review"]
  }
];

export const BMAD_SKILLS_CATALOG = [
  {
    skill: "bmad-help",
    displayName: "BMad Help & Next Step Advisor",
    code: "BH",
    module: "Core",
    phase: "anytime",
    modelProfile: "planning-fast",
    precededBy: [],
    followedBy: [],
    description: "Analyze current project state and recommend the exact next BMAD workflow or skill to run.",
    promptTemplate: (ctx) =>
      ctx.totalStories > 0
        ? `/bmad-help "Analyze the current state of ${ctx.projectName} (${ctx.completedStories}/${ctx.totalStories} stories complete, focus: ${ctx.activeFocus}) and advise the next BMAD workflow"`
        : `/bmad-help "Analyze the ${ctx.projectName} repository (${ctx.techStack}) and recommend the first BMAD-METHOD workflow to initialize planning and context"`
  },
  {
    skill: "bmad-project-context",
    displayName: "Project Context & AGENTS.md Setup",
    code: "PC",
    module: "BMad Method",
    phase: "1-analysis",
    modelProfile: "planning-fast",
    precededBy: [],
    followedBy: ["bmad-product-brief", "bmad-prd"],
    description: "Set up, refresh, or audit repository instructions (AGENTS.md / CONTEXT.md), verified build commands, conventions, and known pitfalls.",
    promptTemplate: (ctx) => `/bmad-project-context "Audit and refresh AGENTS.md and project context for ${ctx.projectName} (${ctx.techStack}) with verified build/test commands and architectural conventions"`
  },
  {
    skill: "bmad-product-brief",
    displayName: "Create or Update Product Brief",
    code: "CB",
    module: "BMad Method",
    phase: "1-analysis",
    modelProfile: "planning-fast",
    precededBy: ["bmad-brainstorming"],
    followedBy: ["bmad-prd"],
    description: "Guided discovery that captures product vision, target users, value proposition, and scope boundaries in a Product Brief.",
    promptTemplate: (ctx) => `/bmad-product-brief "Create or update the product brief for ${ctx.projectName} covering target users, core value proposition, and scope boundaries"`
  },
  {
    skill: "bmad-brainstorming",
    displayName: "Guided Brainstorming Session",
    code: "BP",
    module: "BMad Method",
    phase: "1-analysis",
    modelProfile: "creative-ux",
    precededBy: [],
    followedBy: ["bmad-product-brief", "bmad-spec"],
    description: "Structured ideation session using creative techniques to explore new features, UX workflows, or product differentiators.",
    promptTemplate: (ctx) => `/bmad-brainstorming "Brainstorm high-impact workflow improvements and next-phase capabilities for ${ctx.projectName}"`
  },
  {
    skill: "bmad-prfaq",
    displayName: "Amazon Working Backwards PRFAQ",
    code: "WB",
    module: "BMad Method",
    phase: "1-analysis",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: ["bmad-prd"],
    description: "Write the finished product press release and stakeholder FAQ first to stress-test a new product initiative.",
    promptTemplate: (ctx) => `/bmad-prfaq "Run a Working Backwards PRFAQ challenge for the next major release of ${ctx.projectName}"`
  },
  {
    skill: "bmad-deep-recon",
    displayName: "Deep Domain & Technical Recon",
    code: "RS",
    module: "Core",
    phase: "1-analysis",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: ["bmad-prd", "bmad-architecture"],
    description: "Conduct market, domain, technical, or competitive research with cited sources to ground product and architecture decisions.",
    promptTemplate: (ctx) => `/bmad-deep-recon "Run technical and domain research for ${ctx.projectName} focusing on ${ctx.activeFocus}"`
  },
  {
    skill: "bmad-forge-idea",
    displayName: "Forge & Stress-Test Idea",
    code: "FI",
    module: "Core",
    phase: "1-analysis",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: ["bmad-spec", "bmad-build"],
    description: "Pressure-test an idea from multiple persona perspectives until it is ready for specification or implementation.",
    promptTemplate: (ctx) => `/bmad-forge-idea "Pressure-test our approach to ${ctx.activeFocus} in ${ctx.projectName} before committing to implementation"`
  },
  {
    skill: "bmad-prd",
    displayName: "Create, Edit & Validate PRD",
    code: "PRD",
    module: "BMad Method",
    phase: "2-planning",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-product-brief"],
    followedBy: ["bmad-ux", "bmad-architecture"],
    description: "Create a new PRD, update functional requirements when plans evolve, or validate an existing PRD against BMAD quality gates.",
    promptTemplate: (ctx) =>
      ctx.hasPrd
        ? `/bmad-prd "Validate and update the PRD for ${ctx.projectName} so all functional requirements and success metrics match current delivery"`
        : `/bmad-prd "Create a comprehensive Product Requirements Document (PRD) for ${ctx.projectName} (${ctx.techStack})"`
  },
  {
    skill: "bmad-ux",
    displayName: "Create or Enhance UX Design",
    code: "CU",
    module: "BMad Method",
    phase: "2-planning",
    modelProfile: "creative-ux",
    precededBy: ["bmad-prd"],
    followedBy: ["bmad-architecture", "bmad-build"],
    description: "Capture or refine UX design specifications into DESIGN.md (visual system) and EXPERIENCE.md (interaction flows and states).",
    promptTemplate: (ctx) => `/bmad-ux "Enhance the UI/UX design specifications (DESIGN.md and EXPERIENCE.md) of ${ctx.projectName} focusing on ${ctx.uxFocus}"`
  },
  {
    skill: "bmad-spec",
    displayName: "Distill or Validate Concise Spec",
    code: "SPC",
    module: "BMad Method",
    phase: "2-planning",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: ["bmad-architecture", "bmad-create-epics-and-stories"],
    description: "Condense notes, briefs, or requirements into a sharp SPEC.md and companion artifacts, or validate an existing spec.",
    promptTemplate: (ctx) => `/bmad-spec "Distill and validate the specification for ${ctx.activeFocus} in ${ctx.projectName}"`
  },
  {
    skill: "bmad-architecture",
    displayName: "Technical Architecture Spine",
    code: "CA",
    module: "BMad Method",
    phase: "3-solutioning",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-prd", "bmad-ux"],
    followedBy: ["bmad-create-epics-and-stories"],
    description: "Record or update the technical architecture decisions that keep layers, data access, UI patterns, and epics consistent.",
    promptTemplate: (ctx) =>
      ctx.hasArch
        ? `/bmad-architecture "Review and update the technical architecture document of ${ctx.projectName} for consistency with ${ctx.activeFocus}"`
        : `/bmad-architecture "Create the technical architecture spine for ${ctx.projectName} (${ctx.techStack}) covering layers, data flow, and conventions"`
  },
  {
    skill: "bmad-create-epics-and-stories",
    displayName: "Create Epics & User Stories",
    code: "CE",
    module: "BMad Method",
    phase: "3-solutioning",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-architecture"],
    followedBy: ["bmad-sprint-planning"],
    description: "Decompose PRD requirements and architecture decisions into ordered epics and testable user stories with acceptance criteria.",
    promptTemplate: (ctx) => `/bmad-create-epics-and-stories "Break down the requirements and architecture of ${ctx.projectName} into ordered epics and user stories with acceptance criteria"`
  },
  {
    skill: "bmad-sprint-planning",
    displayName: "Sprint Planning & Readiness Check",
    code: "SP",
    module: "BMad Method",
    phase: "3-solutioning",
    modelProfile: "planning-fast",
    precededBy: ["bmad-create-epics-and-stories"],
    followedBy: ["bmad-build"],
    description: "Check planning completeness (PASS/CONCERNS/FAIL), summarize sprint progress, and synchronize or repair sprint tracking artifacts.",
    promptTemplate: (ctx) => `/bmad-sprint-planning "Summarize sprint progress for ${ctx.projectName}, reconcile tracker statuses with delivered code and artifacts, and identify the next priority action"`
  },
  {
    skill: "bmad-build",
    displayName: "Build Story or Feature",
    code: "BD",
    module: "BMad Method",
    phase: "4-implementation",
    modelProfile: "agentic-coding",
    precededBy: ["bmad-sprint-planning"],
    followedBy: ["bmad-code-review", "bmad-qa-generate-e2e-tests"],
    description: "Standard BMAD implementation flow: clarify intent, create story plan, implement with tests, self-review, and present results.",
    promptTemplate: (ctx) => `/bmad-build "${ctx.nextStoryPrompt}"`
  },
  {
    skill: "bmad-code-review",
    displayName: "Multi-Lens Code Review",
    code: "CR",
    module: "BMad Method",
    phase: "4-implementation",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-build"],
    followedBy: ["bmad-retrospective", "bmad-walkthrough"],
    description: "Run independent code review lenses in parallel (adversarial critique, edge cases, verification gaps, architecture compliance) and triage findings.",
    promptTemplate: (ctx) => `/bmad-code-review "Review the latest implementation changes in ${ctx.projectName} (${ctx.activeFocus}) for defects, edge cases, and architectural compliance"`
  },
  {
    skill: "bmad-review",
    displayName: "Artifact & Diff Multi-Lens Review",
    code: "RV",
    module: "Core",
    phase: "4-implementation",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: [],
    description: "Review any diff, branch, PRD, spec, story plan, or architecture document using adversarial critique, edge-case, and verification lenses.",
    promptTemplate: (ctx) => `/bmad-review "Run a thorough multi-lens review on ${ctx.activeFocus} in ${ctx.projectName} and report triaged findings"`
  },
  {
    skill: "bmad-walkthrough",
    displayName: "Human Review Walkthrough",
    code: "WT",
    module: "BMad Method",
    phase: "4-implementation",
    modelProfile: "planning-fast",
    precededBy: ["bmad-build"],
    followedBy: [],
    description: "Guided walkthrough of a recent change from purpose and architecture down to key files and manual verification steps.",
    promptTemplate: (ctx) => `/bmad-walkthrough "Walk me through the recent changes in ${ctx.projectName} (${ctx.activeFocus}) and how to verify them"`
  },
  {
    skill: "bmad-qa-generate-e2e-tests",
    displayName: "Generate Automated QA & E2E Tests",
    code: "QA",
    module: "BMad Method",
    phase: "4-implementation",
    modelProfile: "agentic-coding",
    precededBy: ["bmad-build"],
    followedBy: ["bmad-retrospective"],
    description: "Generate automated integration, API, and end-to-end verification tests for implemented stories and workflows.",
    promptTemplate: (ctx) => `/bmad-qa-generate-e2e-tests "Create automated QA and E2E verification tests for ${ctx.activeFocus} in ${ctx.projectName}"`
  },
  {
    skill: "bmad-retrospective",
    displayName: "Epic Retrospective & Acceptance",
    code: "ER",
    module: "BMad Method",
    phase: "4-implementation",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-code-review"],
    followedBy: [],
    description: "Review a completed epic against its spec, stories, diffs, commits, and test results to produce an evidence-backed retrospective.",
    promptTemplate: (ctx) => `/bmad-retrospective "${ctx.retroPrompt}"`
  },
  {
    skill: "bmad-correct-course",
    displayName: "Mid-Sprint Course Correction",
    code: "CC",
    module: "BMad Method",
    phase: "2-planning",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: ["bmad-sprint-planning"],
    description: "Assess a significant scope, UX, or technical change during execution and produce a coordinated change proposal across PRD, UX, and epics.",
    promptTemplate: (ctx) => `/bmad-correct-course "Assess the impact of recent changes on ${ctx.projectName}'s PRD, architecture, and remaining stories"`
  },
  {
    skill: "bmad-party-mode",
    displayName: "Multi-Agent Party Mode Roundtable",
    code: "PM",
    module: "Core",
    phase: "anytime",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: [],
    description: "Convene multiple BMAD specialist personas (John PM, Winston Architect, Sally UX, Amelia Dev, Murat QA) for a collaborative roundtable.",
    promptTemplate: (ctx) => `/bmad-party-mode "Convene Winston (Architect), Sally (UX), Amelia (Dev), and Murat (Test Architect) to align on ${ctx.activeFocus} in ${ctx.projectName}"`
  },
  {
    skill: "bmad-advanced-elicitation",
    displayName: "Advanced Elicitation Critique",
    code: "AE",
    module: "Core",
    phase: "anytime",
    modelProfile: "deep-reasoning",
    precededBy: [],
    followedBy: [],
    description: "Push a draft, plan, or design past its first version using Pre-Mortem, First Principles, Red Team, or Socratic questioning.",
    promptTemplate: (ctx) => `/bmad-advanced-elicitation "Apply Pre-Mortem and Red Team analysis to our current plan for ${ctx.activeFocus}"`
  },
  {
    skill: "bmad-testarch-test-design",
    displayName: "TEA Risk-Based Test Design",
    code: "TD",
    module: "Test Architecture",
    phase: "3-solutioning",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-architecture"],
    followedBy: ["bmad-testarch-atdd"],
    description: "Create a risk-based system or epic test strategy identifying P0/P1 risks and verification boundaries.",
    promptTemplate: (ctx) => `/bmad-testarch-test-design "Create a risk-based test plan for ${ctx.activeFocus} in ${ctx.projectName}"`
  },
  {
    skill: "bmad-testarch-atdd",
    displayName: "TEA Acceptance Test-Driven Dev (ATDD)",
    code: "AT",
    module: "Test Architecture",
    phase: "4-implementation",
    modelProfile: "agentic-coding",
    precededBy: ["bmad-testarch-test-design"],
    followedBy: ["bmad-build"],
    description: "Generate failing red-phase acceptance test scaffolds from story acceptance criteria before writing production code.",
    promptTemplate: (ctx) => `/bmad-testarch-atdd "Generate acceptance test scaffolds for ${ctx.nextStoryTitle} in ${ctx.projectName}"`
  },
  {
    skill: "bmad-testarch-trace",
    displayName: "TEA Requirements Traceability & Gate",
    code: "TR",
    module: "Test Architecture",
    phase: "4-implementation",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-code-review"],
    followedBy: ["bmad-retrospective"],
    description: "Generate a requirements-to-tests traceability matrix and release quality gate decision.",
    promptTemplate: (ctx) => `/bmad-testarch-trace "Generate a traceability matrix mapping requirements to unit and E2E tests in ${ctx.projectName}"`
  },
  {
    skill: "bmad-testarch-nfr",
    displayName: "TEA Non-Functional Requirements Audit",
    code: "NR",
    module: "Test Architecture",
    phase: "4-implementation",
    modelProfile: "deep-reasoning",
    precededBy: ["bmad-build"],
    followedBy: [],
    description: "Audit evidence for performance, security, reliability, and maintainability non-functional requirements.",
    promptTemplate: (ctx) => `/bmad-testarch-nfr "Audit non-functional requirements (performance, security, reliability, and UX accessibility) in ${ctx.projectName}"`
  }
];

export const BMAD_AGENTS_CATALOG = [
  { skill: "bmad-agent-pm", name: "John", title: "Product Manager", icon: "📋", module: "bmm", modelProfile: "deep-reasoning", focus: "PRD, Jobs-to-be-Done, prioritization, and scope validation" },
  { skill: "bmad-agent-architect", name: "Winston", title: "System Architect", icon: "🏗️", module: "bmm", modelProfile: "deep-reasoning", focus: "System architecture, boundaries, data models, and technical trade-offs" },
  { skill: "bmad-agent-ux-designer", name: "Sally", title: "UX Designer", icon: "🎨", module: "bmm", modelProfile: "creative-ux", focus: "DESIGN.md, EXPERIENCE.md, interaction flows, and UI accessibility" },
  { skill: "bmad-agent-dev", name: "Amelia", title: "Senior Software Engineer", icon: "💻", module: "bmm", modelProfile: "agentic-coding", focus: "TDD story implementation, clean builds, and defect resolution" },
  { skill: "bmad-agent-analyst", name: "Mary", title: "Business Analyst", icon: "📊", module: "bmm", modelProfile: "planning-fast", focus: "Domain rules, business requirements, and stakeholder analysis" },
  { skill: "bmad-tea", name: "Murat", title: "Master Test Architect", icon: "🧪", module: "tea", modelProfile: "deep-reasoning", focus: "Risk-based test strategy, ATDD, regression gates, and traceability" }
];

// Bounded-scan envelope (C10 / AD-7): binding numbers shared by discovery,
// heuristic reads, and git subprocesses so every call site cites one source.
export const SCAN_LIMITS = Object.freeze({
  maxDepth: 4,
  heuristicReadBytes: 30000,
  gitTimeoutMs: 2500
});

// Reads at most maxBytes bytes from disk (never loads an oversized file whole).
export function safeReadText(filePath, maxBytes = SCAN_LIMITS.heuristicReadBytes) {
  try {
    if (!filePath || maxBytes <= 0 || !existsSync(filePath)) return "";
    const st = statSync(filePath);
    if (!st.isFile()) return "";
    if (st.size <= maxBytes) return readFileSync(filePath, "utf8");
    const fd = openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(maxBytes);
      const read = readSync(fd, buf, 0, maxBytes, 0);
      return buf.toString("utf8", 0, read);
    } finally {
      closeSync(fd);
    }
  } catch {
    return "";
  }
}

// Bounded JSON config read shared by model discovery and workspace profiling
// (a missing path or empty file yields {}; malformed JSON still throws to the
// caller's own error handling, exactly as the former inline copies did).
function readJsonConfig(filePath, maxBytes = SCAN_LIMITS.heuristicReadBytes) {
  if (!filePath || !existsSync(filePath)) return {};
  return JSON.parse(safeReadText(filePath, maxBytes) || "{}");
}

// Shared tool-error text extraction so every surfaced error has one shape.
export function errorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}

function findRuntimeBuiltinConfigPath() {
  const v2RuntimeDir = join(homedir(), ".zcode", "v2", "runtime", "provider");
  const candidates = [];
  function walkRuntime(dir, depth = 0) {
    if (depth > 4 || !existsSync(dir)) return;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkRuntime(full, depth + 1);
        else if (entry.isFile() && entry.name === "zcode-builtin.json") {
          candidates.push({ full, mtimeMs: statSync(full).mtimeMs });
        }
      }
    } catch {}
  }
  walkRuntime(v2RuntimeDir, 0);
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (candidates.length > 0) return candidates[0].full;

  const localAppData = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  const bundledCandidates = [
    join(localAppData, "Programs", "ZCode", "resources", "config", "provider", "zcode-builtin.json"),
    "/Applications/ZCode.app/Contents/Resources/config/provider/zcode-builtin.json",
    "/opt/ZCode/resources/config/provider/zcode-builtin.json"
  ];
  for (const candidate of bundledCandidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function classifyModelCostTier(modelId) {
  const id = String(modelId || "").toLowerCase();
  if (/(?:^|[-_.])(?:flash|lite|mini|haiku|air|argon|oss)(?:$|[-_.])/.test(id)) {
    return "economy";
  }
  if (/(?:^|[-_.])(?:opus|xhigh|thinking|pro|max)(?:$|[-_.])/.test(id)) {
    return "premium";
  }
  return "standard";
}

// Cost tier with per-model override fallback, shared by the ranking guards in
// recommendModelForBmadSkill (discovered models carry costTier; direct inputs may not).
function costTierOf(model) {
  return model.costTier || classifyModelCostTier(model.modelId);
}

function normalizeHostModelEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (entry.id) return entry;
  const pid = String(entry.providerId || "").trim();
  const mid = String(entry.modelId || "").trim();
  if (!pid || !mid) return null;
  return { ...entry, id: `${pid}/${mid}` };
}

/**
 * Keep a complete model catalog when an advisor update carries only a subset.
 * Incoming lists that are at least as large as the stored one replace it;
 * smaller lists merge by id so a partial ListModels read never hides models.
 */
export function mergeHostModelCatalogs(existing = [], incoming = []) {
  const base = (Array.isArray(existing) ? existing : []).map(normalizeHostModelEntry).filter(Boolean);
  const next = (Array.isArray(incoming) ? incoming : []).map(normalizeHostModelEntry).filter(Boolean);
  if (next.length >= base.length) return next;
  const byId = new Map(base.map((m) => [m.id, m]));
  for (const model of next) {
    byId.set(model.id, { ...(byId.get(model.id) || {}), ...model });
  }
  return [...byId.values()];
}

export function applyModelHealthFromQueue(models = [], queueItems = [], now = Date.now()) {
  const cutoff = now - 24 * 60 * 60 * 1000;
  const latest = new Map();
  for (const item of Array.isArray(queueItems) ? queueItems : []) {
    if (!item || item.status !== "failed") continue;
    const summary = String(item.resultSummary || "");
    if (!/rate.?limit|\b429\b|quota/i.test(summary)) continue;
    const timestamp = Date.parse(item.completedAt || item.startedAt || "") || 0;
    if (timestamp < cutoff) continue;
    const modelId = String(item.model || "");
    if (!modelId) continue;
    if (!latest.has(modelId) || latest.get(modelId) < timestamp) {
      latest.set(modelId, timestamp);
    }
  }
  for (const model of Array.isArray(models) ? models : []) {
    if (!model || !latest.has(model.id)) continue;
    model.rateLimited = true;
    model.rateLimitedAt = new Date(latest.get(model.id)).toISOString();
  }
  return models;
}

export function discoverConfiguredModels(persistedHostModels = null) {
  const zcodeV2Dir = join(homedir(), ".zcode", "v2");
  const providerCfgPath = join(zcodeV2Dir, "provider_config.json");
  const settingPath = join(zcodeV2Dir, "setting.json");
  const credentialsPath = join(zcodeV2Dir, "credentials.json");
  const builtinPath = findRuntimeBuiltinConfigPath();

  const personalCfg = readJsonConfig(providerCfgPath, 400000);
  const settingCfg = readJsonConfig(settingPath, 200000);
  const credsCfg = readJsonConfig(credentialsPath, 200000);
  const builtinCfg = readJsonConfig(builtinPath, 500000);

  // 1. Collect builtin regex model rules (for capability enrichment: contextWindow, reasoningLevels, supportsImage, etc.)
  const builtinRegexRules = builtinCfg?.config?.modelConfigRules?.modelRules || [];
  const builtinProviderModelRules = builtinCfg?.config?.modelConfigRules?.builtinProviderModelRules || [];
  const personalModelRules = [
    ...(personalCfg?.config?.modelConfigRules?.providerModelRules || []),
    ...(personalCfg?.config?.modelConfigRules?.manualProviderModelRules || [])
  ];

  function resolveModelCapabilities(providerId, modelId) {
    let enabled = true;
    let properties = {
      contextWindow: 128000,
      inputFormat: { supportsText: true, supportsImage: false, supportsVideo: false, supportsPdf: false },
      supportsToolCall: true,
      supportsJsonSchemaOutput: false,
      supportsNativeWebSearch: false
    };
    let reasoningLevels = ["disabled", "enabled"];

    // Single rule-overlay primitive shared by the builtin-regex and personal
    // rule passes below: enabled flag, properties merge (inputFormat merged
    // one level deep), and reasoning-level values.
    function applyRuleConfig(rule) {
      if (typeof rule.config?.enabled === "boolean") enabled = rule.config.enabled;
      if (rule.config?.properties) {
        properties = {
          ...properties,
          ...rule.config.properties,
          inputFormat: {
            ...properties.inputFormat,
            ...(rule.config.properties.inputFormat || {})
          }
        };
      }
      if (Array.isArray(rule.config?.optionSpecs?.reasoningLevel?.values)) {
        reasoningLevels = [...rule.config.optionSpecs.reasoningLevel.values];
      }
    }

    // Apply builtin regex rules in order
    for (const r of builtinRegexRules) {
      if (!r?.modelMatch) continue;
      try {
        const re = new RegExp(`^(?:${r.modelMatch})$`, "i");
        if (re.test(modelId)) applyRuleConfig(r);
      } catch {}
    }

    // Apply builtin provider-specific model rules (enabled flag only)
    for (const r of builtinProviderModelRules) {
      if (r.providerId === providerId && r.modelId === modelId) {
        if (typeof r.config?.enabled === "boolean") enabled = r.config.enabled;
      }
    }

    // Overlay user's personal model rules from provider_config.json
    for (const r of personalModelRules) {
      if (r.providerId === providerId && r.modelId === modelId) applyRuleConfig(r);
    }

    return {
      enabled,
      contextWindow: properties.contextWindow || 128000,
      supportsImage: Boolean(properties.inputFormat?.supportsImage),
      supportsVideo: Boolean(properties.inputFormat?.supportsVideo),
      supportsPdf: Boolean(properties.inputFormat?.supportsPdf),
      supportsNativeWebSearch: Boolean(properties.supportsNativeWebSearch),
      supportsJsonSchemaOutput: Boolean(properties.supportsJsonSchemaOutput),
      supportsToolCall: properties.supportsToolCall !== false,
      reasoningLevels,
      defaultReasoningLevel: reasoningLevels.at(-1) || "enabled"
    };
  }

  const discovered = [];
  const seen = new Set();

  function registerCandidate({
    providerId,
    providerName,
    providerKind,
    subscriptionPlan,
    modelId,
    caps,
    isCurrent = false
  }) {
    const fullId = `${providerId}/${modelId}`;
    if (!providerId || !modelId || seen.has(fullId) || !caps.enabled) return;
    seen.add(fullId);
    discovered.push({
      id: fullId,
      providerId,
      providerName: providerName || providerId,
      providerKind, // "personal" | "subscription" | "host-runtime"
      subscriptionPlan: subscriptionPlan || null,
      modelId,
      label: `${modelId} · ${providerName || providerId}`,
      costTier: classifyModelCostTier(modelId),
      contextWindow: caps.contextWindow,
      supportsImage: caps.supportsImage,
      supportsVideo: caps.supportsVideo,
      supportsPdf: caps.supportsPdf,
      supportsNativeWebSearch: caps.supportsNativeWebSearch,
      supportsJsonSchemaOutput: caps.supportsJsonSchemaOutput,
      reasoningLevels: caps.reasoningLevels,
      defaultReasoningLevel: caps.defaultReasoningLevel,
      current: isCurrent,
      orderIndex: discovered.length
    });
  }

  const familySelections = settingCfg?.providerFamilyConnectionSelections || {};
  const hasZaiAuth = Boolean(credsCfg["oauth:zai:access_token"] || credsCfg["zcodejwttoken"]);
  const hasBigmodelAuth = Boolean(credsCfg["oauth:bigmodel:access_token"]);

  // 2. Evaluate active Subscription / Account providers based on credentials.json + setting.json
  const personalProviderRules = personalCfg?.config?.providerConfigRules?.providerRules || [];
  const personalProviderMap = new Map(personalProviderRules.map((p) => [p.providerId, p]));
  const providerOrder = personalCfg?.config?.providerOrder || [];

  const activeProvidersSummary = [];
  const personalProviderConfiguredCount = personalProviderRules.filter(
    (pr) => pr.enabled !== false && pr.config?.enabled !== false && pr.config?.visibility !== "hidden" &&
      (pr.config?.access?.type !== "api-key" || String(pr.config?.access?.apiKey || "").trim())
  ).length;

  const builtinProviders = builtinCfg?.config?.providerConfigRules?.providerRules || [];
  for (const bp of builtinProviders) {
    const pid = bp.providerId;
    const access = bp.config?.access || {};
    if (access.type !== "zhipu-account") continue;

    const family = access.accountType; // "zai" | "bigmodel"
    const mode = access.mode; // "individual-coding-plan" | "team-coding-plan" | "start-plan" | ...
    const isAuthenticated = family === "zai" ? hasZaiAuth : family === "bigmodel" ? hasBigmodelAuth : false;
    const selectedMode = familySelections?.[family]?.kind;

    const personalOverride = personalProviderMap.get(pid);
    if (personalOverride && (personalOverride.enabled === false || personalOverride.config?.enabled === false)) {
      continue;
    }

    const planMatches = selectedMode ? selectedMode === mode : mode === "start-plan";
    if (!isAuthenticated || !planMatches) continue;

    const hasCodingPlanEntitlement = Object.keys(credsCfg).some(
      (k) => k.startsWith("project-key-location:") && k.includes(`%22${family}%22`)
    );
    const explicitlyInProviderOrder = providerOrder.includes(pid);
    if ((mode === "individual-coding-plan" || mode === "team-coding-plan") && !hasCodingPlanEntitlement) {
      continue;
    }
    if (personalProviderConfiguredCount > 0 && providerOrder.length > 0 && !explicitlyInProviderOrder && mode === "start-plan") {
      continue;
    }

    const modelIds = bp.config?.builtinModelIds || [];
    let addedCount = 0;
    for (const mid of modelIds) {
      const caps = resolveModelCapabilities(pid, mid);
      const beforeLen = discovered.length;
      registerCandidate({
        providerId: pid,
        providerName: bp.providerName || pid,
        providerKind: "subscription",
        subscriptionPlan: mode,
        modelId: mid,
        caps
      });
      if (discovered.length > beforeLen) addedCount++;
    }
    if (addedCount > 0) {
      activeProvidersSummary.push({
        providerId: pid,
        providerName: bp.providerName || pid,
        kind: "subscription",
        plan: mode,
        modelCount: addedCount
      });
    }
  }

  // 3. Evaluate active Personal / Custom Providers in providerOrder
  const orderedPersonalRules = [
    ...providerOrder.map((id) => personalProviderMap.get(id)).filter(Boolean),
    ...personalProviderRules.filter((p) => !providerOrder.includes(p.providerId))
  ];

  for (const pr of orderedPersonalRules) {
    const pid = pr.providerId;
    const pConfig = pr.config || {};
    if (pr.enabled === false || pConfig.enabled === false || pConfig.visibility === "hidden") {
      continue;
    }
    if (pConfig.access?.type === "api-key" && !String(pConfig.access?.apiKey || "").trim()) {
      continue;
    }

    const rawModelIds = [
      ...(pConfig.modelOrder || []),
      ...(pConfig.personalModelIds || []),
      ...(pConfig.builtinModelIds || []),
      ...personalModelRules.filter((m) => m.providerId === pid).map((m) => m.modelId)
    ];
    const uniqueModelIds = [...new Set(rawModelIds)];

    let addedCount = 0;
    for (const mid of uniqueModelIds) {
      const caps = resolveModelCapabilities(pid, mid);
      const beforeLen = discovered.length;
      registerCandidate({
        providerId: pid,
        providerName: pr.providerName || pid,
        providerKind: "personal",
        subscriptionPlan: pConfig.group || "custom-provider",
        modelId: mid,
        caps
      });
      if (discovered.length > beforeLen) addedCount++;
    }
    if (addedCount > 0) {
      activeProvidersSummary.push({
        providerId: pid,
        providerName: pr.providerName || pid,
        kind: "personal",
        plan: pConfig.group || "api-key",
        modelCount: addedCount
      });
    }
  }

  // 4. Overlay the live host catalog. Live entries override matching disk models
  //    (including explicit disabledReason exclusions), while a partial advisor
  //    update still preserves unrelated models that disk discovery already found.
  const allRuntimeEntries = (Array.isArray(persistedHostModels) ? persistedHostModels : [])
    .map((hm) => {
      const normalized = normalizeHostModelEntry(hm);
      if (!normalized) return null;
      const pid = normalized.providerId || String(normalized.id).split("/")[0];
      const mid = normalized.modelId || String(normalized.id).split("/").slice(1).join("/");
      if (!pid || !mid) return null;
      return { ...normalized, id: `${pid}/${mid}`, providerId: pid, modelId: mid };
    })
    .filter(Boolean);

  const disabledRuntimeIds = new Set(
    allRuntimeEntries.filter((hm) => hm.disabledReason).map((hm) => hm.id)
  );
  let runtimeDisabledCount = 0;
  if (disabledRuntimeIds.size > 0) {
    for (let i = discovered.length - 1; i >= 0; i--) {
      if (disabledRuntimeIds.has(discovered[i].id)) {
        const removed = discovered.splice(i, 1)[0];
        seen.delete(removed.id);
        runtimeDisabledCount += 1;
        const row = activeProvidersSummary.find((p) => p.providerId === removed.providerId);
        if (row) row.modelCount = Math.max(0, row.modelCount - 1);
      }
    }
    for (let i = activeProvidersSummary.length - 1; i >= 0; i--) {
      if (activeProvidersSummary[i].modelCount <= 0) {
        activeProvidersSummary.splice(i, 1);
      }
    }
  }

  const runtimeModels = allRuntimeEntries.filter((hm) => !hm.disabledReason);
  let runtimeMerged = 0;
  const runtimeAddedCounts = new Map();

  // Kind/plan derivation shared by runtime model registration and the
  // per-provider summary rows below.
  function runtimeProviderMeta(pid) {
    return pid.startsWith("account:")
      ? { kind: "subscription", plan: pid.replace(/^account:/, "") }
      : { kind: "personal", plan: "runtime" };
  }

  for (const hm of runtimeModels) {
    const pid = hm.providerId;
    const mid = hm.modelId;
    const fullId = hm.id;
    const baseCaps = resolveModelCapabilities(pid, mid);
    const runtimeCaps = {
      ...baseCaps,
      enabled: true,
      contextWindow: hm.contextWindow || baseCaps.contextWindow,
      reasoningLevels:
        Array.isArray(hm.reasoningLevels) && hm.reasoningLevels.length > 0
          ? hm.reasoningLevels
          : baseCaps.reasoningLevels,
      defaultReasoningLevel: hm.defaultReasoningLevel || baseCaps.defaultReasoningLevel
    };
    const existing = discovered.find((m) => m.id === fullId);
    if (existing) {
      existing.contextWindow = runtimeCaps.contextWindow;
      existing.reasoningLevels = runtimeCaps.reasoningLevels;
      existing.defaultReasoningLevel = runtimeCaps.defaultReasoningLevel;
      if (hm.providerLabel) {
        existing.providerName = hm.providerLabel;
        existing.label = `${existing.modelId} · ${hm.providerLabel}`;
        const row = activeProvidersSummary.find((p) => p.providerId === pid);
        if (row) row.providerName = hm.providerLabel;
      }
      existing.costTier = classifyModelCostTier(mid);
      if (typeof hm.current === "boolean") existing.current = hm.current;
      runtimeMerged += 1;
    } else {
      const beforeLen = discovered.length;
      const meta = runtimeProviderMeta(pid);
      registerCandidate({
        providerId: pid,
        providerName: hm.providerLabel || pid,
        providerKind: meta.kind,
        subscriptionPlan: meta.plan,
        modelId: mid,
        caps: runtimeCaps,
        isCurrent: Boolean(hm.current)
      });
      if (discovered.length > beforeLen) {
        runtimeMerged += 1;
        runtimeAddedCounts.set(pid, (runtimeAddedCounts.get(pid) || 0) + 1);
      }
    }
  }

  for (const [pid, count] of runtimeAddedCounts) {
    const row = activeProvidersSummary.find((p) => p.providerId === pid);
    if (row) {
      row.modelCount += count;
    } else {
      const sample = runtimeModels.find((hm) => hm.providerId === pid);
      const meta = runtimeProviderMeta(pid);
      activeProvidersSummary.push({
        providerId: pid,
        providerName: sample?.providerLabel || pid,
        kind: meta.kind,
        plan: meta.plan,
        modelCount: count
      });
    }
  }

  return {
    models: discovered,
    providerState: {
      activeProviders: activeProvidersSummary,
      subscriptionSelections: familySelections,
      hasZaiAuth,
      hasBigmodelAuth,
      syncedFromRuntime: runtimeMerged > 0 || runtimeDisabledCount > 0
    }
  };
}

export function scoreModelForBmadProfile(model, profile) {
  const idLower = String(model.modelId || "").toLowerCase();
  const levels = model.reasoningLevels || [];
  const ctxWin = Number(model.contextWindow || 128000);

  // 1. Dynamic Reasoning Capability Score (from optionSpecs.reasoningLevel + generic capability tokens)
  let reasoningScore = 0;
  if (levels.includes("max") || levels.includes("xhigh")) reasoningScore += 5;
  else if (levels.includes("high")) reasoningScore += 3.5;
  else if (levels.includes("enabled")) reasoningScore += 2;

  if (/(?:^|[-_.])(?:xhigh|max|thinking|reasoner|r1|o1|o3|pro|opus)(?:$|[-_.])/i.test(idLower)) {
    reasoningScore += 4;
  } else if (/(?:^|[-_.])(?:high|sonnet|hydrogen|plus)(?:$|[-_.])/i.test(idLower)) {
    reasoningScore += 2.5;
  } else if (/(?:^|[-_.])(?:medium|argon|turbo)(?:$|[-_.])/i.test(idLower)) {
    reasoningScore += 1;
  }
  if (/(?:^|[-_.])(?:low|lite|nano|mini|air)(?:$|[-_.])/i.test(idLower)) {
    reasoningScore -= 2.5;
  }
  if (/image/i.test(idLower) && ctxWin < 100000) {
    reasoningScore -= 4;
  }

  // 2. Context Window Score (normalized 0..4)
  const contextScore = Math.min(4, Math.log2(Math.max(16384, ctxWin) / 16384) * 0.65);

  // 3. Multimodal & Visual Score
  let visualScore = 0;
  if (model.supportsImage) visualScore += 3;
  if (model.supportsPdf) visualScore += 1.5;
  if (model.supportsVideo) visualScore += 1;
  if (model.supportsNativeWebSearch) visualScore += 1.5;
  if (/(?:^|[-_.])(?:vl|vision|omni|hydrogen|opus|sonnet)(?:$|[-_.])/i.test(idLower)) {
    visualScore += 1.5;
  }

  // 4. Agentic Coding & Structured Execution Score
  let codingScore = 0;
  if (model.supportsJsonSchemaOutput) codingScore += 2.5;
  if (model.supportsToolCall !== false) codingScore += 1.5;
  if (/(?:^|[-_.])(?:codex|code|sonnet|opus|argon|deepseek|qwen|glm-5\.3)(?:$|[-_.])/i.test(idLower)) {
    codingScore += 2.5;
  }
  if (/(?:^|[-_.])(?:high)(?:$|[-_.])/i.test(idLower)) {
    codingScore += 1.5;
  }
  if (/(?:^|[-_.])(?:low|lite|image)(?:$|[-_.])/i.test(idLower)) {
    codingScore -= 2.5;
  }

  // 5. Speed & Throughput Score
  let speedScore = 0;
  if (/(?:^|[-_.])(?:flash|turbo|argon|mini|haiku|air|lite)(?:$|[-_.])/i.test(idLower)) {
    speedScore += 4.5;
  }
  if (/gemini/i.test(idLower) && /(?:flash|argon|lite)/i.test(idLower)) {
    speedScore += 3.5;
  }
  if (/(?:^|[-_.])(?:high|medium)(?:$|[-_.])/i.test(idLower) && !/opus|sonnet|xhigh/i.test(idLower)) {
    speedScore += 1.0;
  }
  if (/image/i.test(idLower) && ctxWin < 100000) {
    speedScore -= 5;
  }

  // 6. Cost-Efficiency Score (avoids spending expensive Opus/Sonnet/xhigh models on simple tasks)
  let costEfficiencyScore = 0;
  if (/gemini/i.test(idLower) && /(?:flash|argon)/i.test(idLower)) {
    costEfficiencyScore += 5.0;
    if (/(?:^|[-_.])(?:argon|flash)(?:$|[-_.])/i.test(idLower) && !/(?:xhigh|high|lite)/i.test(idLower)) {
      costEfficiencyScore += 1.5; // sweet-spot standard Gemini Argon / Flash
    }
  } else if (/(?:flash|mini|haiku|air|lite)/i.test(idLower)) {
    costEfficiencyScore += 3.0;
  }
  if (/(?:opus|xhigh|max|thinking|(?:^|[-_.])pro(?:$|[-_.]))/i.test(idLower)) {
    costEfficiencyScore -= 6.0;
  } else if (/sonnet/i.test(idLower)) {
    costEfficiencyScore -= 4.0;
  }

  // Slight tie-breaker preference for current model or earlier provider order
  const orderBonus = Math.max(0, 1 - (model.orderIndex || 0) * 0.02) + (model.current ? 0.4 : 0);

  if (profile === "deep-reasoning") {
    return reasoningScore * 3.0 + contextScore * 2.0 + (model.supportsJsonSchemaOutput ? 2 : 0) + costEfficiencyScore * 1.2 + orderBonus;
  }
  if (profile === "creative-ux") {
    const geminiUxBonus = /gemini/i.test(idLower) && /hydrogen/i.test(idLower) ? 6.0 : 0;
    return visualScore * 3.0 + geminiUxBonus + reasoningScore * 1.6 + contextScore * 1.5 + costEfficiencyScore * 1.6 + orderBonus;
  }
  if (profile === "agentic-coding") {
    const balancedCodingBonus = /sonnet|codex/i.test(idLower) ? 2.5 : 0;
    return codingScore * 3.0 + balancedCodingBonus + reasoningScore * 1.6 + contextScore * 1.5 + speedScore * 0.9 + costEfficiencyScore * 2.0 + orderBonus;
  }
  // "planning-fast": simple, synthesis, planning, triage, and walkthrough tasks — prefer fast cost-effective Gemini Flash/Argon
  return costEfficiencyScore * 3.2 + speedScore * 2.5 + contextScore * 1.2 + orderBonus;
}

export function recommendModelForBmadSkill(skillName, availableModels, customProfile) {
  const cleanSkill = String(skillName || "").replace(/^\//, "").toLowerCase();
  const catalogEntry = BMAD_SKILLS_CATALOG.find((s) => s.skill === cleanSkill);
  const profile =
    customProfile ||
    catalogEntry?.modelProfile ||
    v7ProfileForSkill(cleanSkill) ||
    (/ux|design|brainstorm/i.test(cleanSkill)
      ? "creative-ux"
      : /build|qa|atdd|automate|dev/i.test(cleanSkill)
        ? "agentic-coding"
        : /arch|prd|review|retro|correct|party|elicit|prfaq|trace|nfr/i.test(cleanSkill)
          ? "deep-reasoning"
          : "planning-fast");

  const tierMeta = {
    "deep-reasoning": "🧠 Deep Reasoning & Architecture",
    "creative-ux": "🎨 UX & Visual Systems",
    "agentic-coding": "💻 Agentic Coding & TDD",
    "planning-fast": "⚡ Fast Planning & Synthesis"
  };

  if (!Array.isArray(availableModels) || availableModels.length === 0) {
    return {
      modelId: "",
      shortName: "host-default",
      providerName: "Default Provider",
      tier: tierMeta[profile] || "🤖 Dynamic Model",
      reason: "Uses your active ZCode session default model (no enabled provider rules detected on disk)."
    };
  }

  const healthy = availableModels.filter((m) => !m.rateLimited);
  const rankingPool = healthy.length > 0 ? healthy : availableModels;
  const ranked = [...rankingPool]
    .map((m) => ({
      model: m,
      score: scoreModelForBmadProfile(m, profile)
    }))
    .sort((a, b) => b.score - a.score);

  const picked = ranked[0].model;
  // Economy guard: when a premium model barely leads, prefer a cheaper model
  // within 10% of its score. Deep reasoning still gets a strong, balanced pick.
  const topScore = ranked[0].score;
  let finalPick = picked;
  if (profile === "deep-reasoning") {
    // Keep deep work on a balanced (standard-cost) model when one is close.
    // Avoid downgrading architecture or review work to a budget model.
    const balanced = ranked.find(
      (r) => costTierOf(r.model) === "standard" && r.score >= topScore * 0.9
    );
    if (balanced) finalPick = balanced.model;
  } else if (costTierOf(picked) === "premium") {
    const cheaper = ranked.find(
      (r) => costTierOf(r.model) !== "premium" && r.score >= topScore * 0.9
    );
    if (cheaper) finalPick = cheaper.model;
  }
  const ctxK = Math.round((finalPick.contextWindow || 128000) / 1000);
  const capBadges = [
    `${ctxK}k ctx`,
    finalPick.reasoningLevels?.length > 2 ? `reasoning: ${finalPick.defaultReasoningLevel}` : null,
    finalPick.supportsImage ? "vision" : null,
    finalPick.supportsNativeWebSearch ? "web-search" : null
  ]
    .filter(Boolean)
    .join(", ");

  const costTier = costTierOf(finalPick);
  const sourceDesc =
    finalPick.providerKind === "subscription"
      ? `active '${finalPick.providerName}' subscription`
      : `active '${finalPick.providerName}' provider`;

  return {
    modelId: finalPick.id,
    shortName: finalPick.modelId,
    providerName: finalPick.providerName,
    providerKind: finalPick.providerKind,
    costTier,
    tier: tierMeta[profile] || "🤖 Dynamic Fit",
    reason: `Dynamically ranked #1 among ${availableModels.length} available models from ${sourceDesc} (${capBadges}, ${costTier} cost) for ${cleanSkill || profile}.`
  };
}

function detectWorkspaceProfile(workspaceRoot, configProjectName = "") {
  let projectName = basename(workspaceRoot);
  const stacks = [];

  try {
    const rootEntries = existsSync(workspaceRoot) ? readdirSync(workspaceRoot) : [];
    const slnFile = rootEntries.find((f) => f.endsWith(".sln") || f.endsWith(".slnx"));
    if (slnFile) {
      stacks.push(".NET / C#");
      if (!projectName || projectName === ".") projectName = slnFile.replace(/\.slnx?$/i, "");
    }
    if (rootEntries.includes("package.json")) {
      const pkg = readJsonConfig(join(workspaceRoot, "package.json"));
      if (pkg.name && projectName === basename(workspaceRoot)) {
        projectName = pkg.name.replace(/^@[^/]+\//, "");
      }
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.react || deps.next || deps.vue || deps.svelte) stacks.push("Web / TypeScript / JS");
      else stacks.push("Node.js / JS");
    }
    if (rootEntries.includes("pyproject.toml") || rootEntries.includes("requirements.txt")) {
      stacks.push("Python");
    }
    if (rootEntries.includes("Cargo.toml")) {
      stacks.push("Rust");
    }
    if (rootEntries.includes("go.mod")) {
      stacks.push("Go");
    }
    if (rootEntries.includes("pom.xml") || rootEntries.includes("build.gradle") || rootEntries.includes("build.gradle.kts")) {
      stacks.push("Java / JVM");
    }
  } catch {}

  const configToml = safeReadText(join(workspaceRoot, "_bmad", "config.toml"));
  const projMatch = /project_name\s*=\s*"([^"]+)"/.exec(configToml);
  if (configProjectName) projectName = configProjectName;
  else if (projMatch) projectName = projMatch[1];
  const bmmYaml = safeReadText(join(workspaceRoot, "_bmad", "bmm", "config.yaml"));
  const yamlProjMatch = /project_name:\s*["']?([^"'\r\n]+)["']?/.exec(bmmYaml);
  if (!configProjectName && !projMatch && yamlProjMatch) projectName = yamlProjMatch[1].trim();

  return {
    projectName,
    techStack: stacks.length > 0 ? stacks.join(" · ") : "Software Project"
  };
}

function parseFrontmatter(markdown) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) return {};
  const meta = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    let val = line.slice(colon + 1).trim();
    const commentIdx = val.indexOf(" #");
    if (commentIdx >= 0) val = val.slice(0, commentIdx).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (val.startsWith("[") && val.endsWith("]")) {
      val = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
        .filter(Boolean);
    }
    meta[key] = val;
  }
  return meta;
}

function stripTomlInlineComment(rawVal) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  let bracketDepth = 0;
  for (let i = 0; i < rawVal.length; i++) {
    const ch = rawVal[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inDouble && ch === "\\") {
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
    } else if (!inDouble && ch === "'") {
      inSingle = !inSingle;
    } else if (!inSingle && !inDouble) {
      if (ch === "[") bracketDepth++;
      else if (ch === "]" && bracketDepth > 0) bracketDepth--;
      else if (ch === "#" && bracketDepth === 0) {
        return rawVal.slice(0, i).trim();
      }
    }
  }
  return rawVal.trim();
}

function parseTomlBlocks(tomlText, blockTag) {
  const blocks = [];
  const headerRegex = new RegExp(`^\\[\\[${blockTag}\\]\\]\\s*(?:#.*)?$`, "gm");
  const matches = [...tomlText.matchAll(headerRegex)];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : tomlText.length;
    const chunk = tomlText.slice(start, end);
    const item = {};
    for (const rawLine of chunk.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      let v = stripTomlInlineComment(line.slice(eq + 1).trim());
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      } else if (v.startsWith("[") && v.endsWith("]")) {
        v = v
          .slice(1, -1)
          .split(",")
          .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
          .filter(Boolean);
      } else if (/^\d+$/.test(v)) {
        v = Number(v);
      } else if (v === "true" || v === "false") {
        v = v === "true";
      }
      item[k] = v;
    }
    blocks.push(item);
  }
  return blocks;
}

function parseSprintStatusYaml(yamlText) {
  const statusMap = {};
  let inDevStatus = false;
  for (const rawLine of yamlText.split(/\r?\n/)) {
    if (/^development_status:\s*$/.test(rawLine.trim())) {
      inDevStatus = true;
      continue;
    }
    if (!inDevStatus) continue;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cleanLine = trimmed.replace(/\s+#.*$/, "");
    const colonIdx = cleanLine.indexOf(":");
    if (colonIdx > 0) {
      const k = cleanLine.slice(0, colonIdx).trim();
      const v = cleanLine.slice(colonIdx + 1).trim();
      if (k && v) {
        statusMap[k] = v;
      }
    }
  }
  return statusMap;
}

function parseEpicsMarkdown(epicsMdText) {
  const epicTitles = {};
  const storyDetails = {};
  const epicHeaderRegex = /^##\s+Epic\s+(\d+)\s*[:—-]\s*(.+)$/gm;
  for (const m of epicsMdText.matchAll(epicHeaderRegex)) {
    epicTitles[m[1]] = m[2].trim();
  }
  const storyHeaderRegex = /^###\s+Story\s+(\d+)\.(\d+)\s*[:—-]\s*(.+)$/gm;
  for (const m of epicsMdText.matchAll(storyHeaderRegex)) {
    storyDetails[`${m[1]}-${m[2]}`] = {
      epicNum: Number(m[1]),
      storyNum: Number(m[2]),
      title: m[3].trim()
    };
  }
  return { epicTitles, storyDetails };
}

function normalizeStatus(raw) {
  const s = String(raw || "").toLowerCase().trim();
  if (["done", "complete", "completed", "passed", "verified", "closed", "shipped"].includes(s)) return "done";
  if (s === "built") return "built";
  if (s === "blocked") return "blocked";
  if (s === "dropped") return "dropped";
  if (["in-review", "review", "testing", "qa"].includes(s)) return "review";
  if (["in-progress", "active", "doing", "started", "wip"].includes(s)) return "in-progress";
  if (["ready-for-dev", "ready"].includes(s)) return "ready";
  return "backlog";
}

export function parseTestReportSummary(text) {
  const fm = parseFrontmatter(text);
  const testSummaryMatch = /Total\s*:\s*(\d+)\s*,\s*Passed\s*:\s*(\d+)\s*,\s*Failed\s*:\s*(\d+)/i.exec(text);
  let failed = 0;
  let passed = 0;
  let total = 0;
  let found = false;

  if (fm && (fm.failCount !== undefined || fm.failed !== undefined)) {
    failed = Number(fm.failCount !== undefined ? fm.failCount : fm.failed) || 0;
    passed = Number(fm.passCount !== undefined ? fm.passCount : fm.passed) || 0;
    total = Number(fm.totalCount !== undefined ? fm.totalCount : (fm.total || (passed + failed))) || 0;
    found = true;
  } else if (testSummaryMatch) {
    total = Number(testSummaryMatch[1]);
    passed = Number(testSummaryMatch[2]);
    failed = Number(testSummaryMatch[3]);
    found = true;
  } else {
    const failMatch = /\bfailCount\s*[:=]\s*(\d+)/i.exec(text) || /\bfailed\s*[:=]\s*(\d+)/i.exec(text);
    if (failMatch) {
      failed = Number(failMatch[1]);
      found = true;
    }
    const passMatch = /\bpassCount\s*[:=]\s*(\d+)/i.exec(text) || /\bpassed\s*[:=]\s*(\d+)/i.exec(text);
    if (passMatch) {
      passed = Number(passMatch[1]);
    }
    total = passed + failed;
  }
  let failingSuiteName = "";
  if (failed > 0 && testSummaryMatch) {
    const suiteMatch = /([A-Za-z0-9_]+Tests)\b/.exec(text.slice(testSummaryMatch.index, testSummaryMatch.index + 500));
    if (suiteMatch) failingSuiteName = suiteMatch[1];
  }
  return { found, total, passed, failed, failingSuiteName };
}

// Git subprocess timeout budgets: quick metadata probe vs bounded output capture.
const GIT_METADATA_TIMEOUT_MS = SCAN_LIMITS.gitTimeoutMs;
const GIT_CAPTURE_TIMEOUT_MS = SCAN_LIMITS.gitTimeoutMs;

// Single git-capture primitive: bounded, stdout-only (stderr ignored), and
// empty string on any failure/timeout. Shared by runGitInfo and
// inspectWorkspaceArtifact so every git subprocess has one timeout shape.
function runGitCaptureResult(workspaceRoot, args, timeoutMs) {
  try {
    const stdout = execFileSync("git", ["-C", workspaceRoot, ...args], {
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "ignore"]
    });
    return { ok: true, stdout };
  } catch {
    return { ok: false, stdout: "" };
  }
}

function runGitCapture(workspaceRoot, args, timeoutMs) {
  return runGitCaptureResult(workspaceRoot, args, timeoutMs).stdout;
}

function parseGitStatusBranchHeader(headerLine) {
  const raw = headerLine.slice(3).trim();
  if (!raw || raw.startsWith("HEAD (no branch)")) return "HEAD";
  const unborn = /^(?:No commits yet on|Initial commit on)\s+(.+)$/.exec(raw);
  if (unborn) return unborn[1].trim() || "main";
  const dots = raw.indexOf("...");
  const base = dots >= 0 ? raw.slice(0, dots) : raw.replace(/\s+\[[^\]]*\]$/, "");
  return base.trim() || "main";
}

function runGitInfo(workspaceRoot) {
  const info = {
    branch: "main",
    modifiedFiles: [],
    deletedBmadConfigFiles: 0,
    untrackedFiles: [],
    skillInstallChanges: [],
    recentCommits: []
  };

  const statusRes = runGitCaptureResult(
    workspaceRoot,
    ["-c", "status.relativePaths=true", "-c", "color.status=false", "status", "--short", "--branch", "--", "."],
    GIT_CAPTURE_TIMEOUT_MS
  );
  if (!statusRes.ok) {
    return info;
  }

  for (const line of statusRes.stdout.split(/\r?\n/).filter(Boolean)) {
    if (line.startsWith("## ")) {
      info.branch = parseGitStatusBranchHeader(line);
      continue;
    }
    const code = line.slice(0, 2);
    let file = line.slice(3).trim();
    if ((code.includes("R") || code.includes("C")) && file.includes(" -> ")) {
      file = file.split(" -> ").pop().trim();
    }
    file = file.replace(/^"|"$/g, "").replace(/\\/g, "/");
    if (!file || file === ".." || file.startsWith("../") || isAbsolute(file)) continue;
    if (isUpstreamSkillInstallPath(file)) {
      info.skillInstallChanges.push({ status: code.trim(), path: file });
    } else if (code === "??" && /(?:^|\/)\.(?:agents|zcode|claude)\/$/.test(file)) {
      let entries = [];
      try {
        entries = readdirSync(join(workspaceRoot, file), { withFileTypes: true });
      } catch {}
      if (entries.length === 0) {
        info.untrackedFiles.push(file);
      } else {
        for (const sub of entries) {
          const subPath = `${file}${sub.name}${sub.isDirectory() ? "/" : ""}`;
          if (isUpstreamSkillInstallPath(subPath)) info.skillInstallChanges.push({ status: "??", path: subPath });
          else info.untrackedFiles.push(subPath);
        }
      }
    } else if (code.includes("D") && file.startsWith("_bmad/")) {
      info.deletedBmadConfigFiles++;
    } else if (code === "??") {
      info.untrackedFiles.push(file);
    } else {
      info.modifiedFiles.push({ status: code.trim(), path: file });
    }
  }

  const logOut = runGitCapture(workspaceRoot, ["log", "-n", "12", "--oneline"], GIT_CAPTURE_TIMEOUT_MS);
  info.recentCommits = logOut
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const sp = line.indexOf(" ");
      return sp > 0 ? { sha: line.slice(0, sp), subject: line.slice(sp + 1) } : { sha: line, subject: "" };
    });

  return info;
}

function walkFiles(dir, rootDir, maxDepth = 4, depth = 0, out = [], ignoreDir = null) {
  if (depth > maxDepth || !existsSync(dir)) return out;
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (
      entry.name.startsWith(".git") ||
      entry.name === "node_modules" ||
      entry.name === "bin" ||
      entry.name === "obj" ||
      entry.name === "plugins"
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (ignoreDir && ignoreDir(full)) continue;
      walkFiles(full, rootDir, maxDepth, depth + 1, out, ignoreDir);
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      if ([".md", ".toml", ".yaml", ".yml", ".csv", ".json"].includes(ext)) {
        const st = statSync(full);
        out.push({
          name: entry.name,
          relPath: relative(rootDir, full).replace(/\\/g, "/"),
          fullPath: full,
          size: st.size,
          mtimeMs: st.mtimeMs
        });
      }
    }
  }
  return out;
}

export function getStateFilePath(workspaceRoot, { ensureDir = true } = {}) {
  const dir = join(workspaceRoot, ".zcode", "bmad-companion");
  if (ensureDir && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return join(dir, "state.json");
}

export function loadPersistedState(workspaceRoot) {
  const file = getStateFilePath(workspaceRoot, { ensureDir: false });
  try {
    if (existsSync(file)) {
      return JSON.parse(readFileSync(file, "utf8"));
    }
  } catch {}
  return {
    lastUserPrompt: "",
    lastUserPromptAt: null,
    lastAssistantMessage: "",
    lastTurnAnalyzedAt: null,
    recentTouchedFiles: [],
    recentConversations: [],
    sessionlessTurns: [],
    turnCount: 0,
    agentAdvisorOverride: null,
    storyOverrides: {},
    lastLaunchedSession: null,
    taskQueue: createDefaultTaskQueueState()
  };
}

// AD-18 conversation memory: hard snippet caps applied at capture
// (hook-runner) and to incoming snippet fields in the gateway merge; existing
// non-empty snippets are preserved (never blanked by an omitted/empty partial).
// Each conversation retains up to maxTurnsPerConversation turns so Current Focus
// keeps a full-conversation summary rather than only the last turn/3 prompts.
export const CONVERSATION_LIMITS = Object.freeze({
  maxConversations: 3,
  maxTurnsPerConversation: 50,
  promptSnippetChars: 300,
  outcomeSnippetChars: 400
});

const CONVERSATION_SNIPPET_FIELDS = Object.freeze({
  promptSnippet: CONVERSATION_LIMITS.promptSnippetChars,
  outcomeSnippet: CONVERSATION_LIMITS.outcomeSnippetChars
});

function normalizeTurnEntry(turn) {
  if (!turn || typeof turn !== "object") return null;
  const promptSnippet =
    typeof turn.promptSnippet === "string"
      ? turn.promptSnippet.slice(0, CONVERSATION_LIMITS.promptSnippetChars)
      : "";
  const outcomeSnippet =
    typeof turn.outcomeSnippet === "string"
      ? turn.outcomeSnippet.slice(0, CONVERSATION_LIMITS.outcomeSnippetChars)
      : "";
  if (!promptSnippet.trim() && !outcomeSnippet.trim()) return null;
  return {
    ...(promptSnippet ? { promptSnippet } : {}),
    ...(outcomeSnippet ? { outcomeSnippet } : {}),
    ...(turn.promptAt ? { promptAt: turn.promptAt } : {}),
    ...(turn.completedAt ? { completedAt: turn.completedAt } : {}),
    ...(typeof turn.touchedCount === "number" ? { touchedCount: turn.touchedCount } : {})
  };
}

function applyTurnEvents(existingTurns, fallbackEntry, incomingEntry) {
  let turns = Array.isArray(existingTurns)
    ? existingTurns.map(normalizeTurnEntry).filter(Boolean)
    : [];
  if (
    turns.length === 0 &&
    fallbackEntry &&
    (String(fallbackEntry.promptSnippet || "").trim() || String(fallbackEntry.outcomeSnippet || "").trim())
  ) {
    const seeded = normalizeTurnEntry(fallbackEntry);
    if (seeded) turns.push(seeded);
  }
  if (Array.isArray(incomingEntry?.turns)) {
    turns = incomingEntry.turns.map(normalizeTurnEntry).filter(Boolean);
  }
  if (incomingEntry?.appendTurn && typeof incomingEntry.appendTurn === "object") {
    const promptSnippet = String(incomingEntry.appendTurn.promptSnippet || "").slice(
      0,
      CONVERSATION_LIMITS.promptSnippetChars
    );
    const promptAt = incomingEntry.appendTurn.promptAt || incomingEntry.updatedAt || null;
    if (promptSnippet.trim()) {
      const last = turns[turns.length - 1];
      if (last && !last.completedAt && last.promptSnippet === promptSnippet) {
        if (promptAt) last.promptAt = promptAt;
      } else {
        turns.push({
          promptSnippet,
          ...(promptAt ? { promptAt } : {})
        });
      }
    }
  }
  if (incomingEntry?.completeTurn && typeof incomingEntry.completeTurn === "object") {
    const outcomeSnippet = String(incomingEntry.completeTurn.outcomeSnippet || "").slice(
      0,
      CONVERSATION_LIMITS.outcomeSnippetChars
    );
    const completedAt = incomingEntry.completeTurn.completedAt || incomingEntry.completedAt || null;
    const touchedCount = incomingEntry.completeTurn.touchedCount;
    if (outcomeSnippet.trim() || completedAt) {
      const last = turns[turns.length - 1];
      if (last && !last.completedAt) {
        if (outcomeSnippet.trim()) last.outcomeSnippet = outcomeSnippet;
        if (completedAt) last.completedAt = completedAt;
        if (typeof touchedCount === "number") last.touchedCount = touchedCount;
      } else if (outcomeSnippet.trim()) {
        turns.push({
          ...(outcomeSnippet.trim() ? { outcomeSnippet } : {}),
          ...(completedAt ? { completedAt } : {}),
          ...(typeof touchedCount === "number" ? { touchedCount } : {})
        });
      }
    }
  }
  return turns.slice(-CONVERSATION_LIMITS.maxTurnsPerConversation);
}

// Field-preserving upsert/dedup/cap merge for recentConversations (AD-3/AD-18):
// keyed by sessionId, updated sessions move to index 0, the array is capped at
// 3 newest-first entries, existing non-empty snippets are never blanked by an
// omitted/empty partial field, and an omitted partial array leaves the buffer
// untouched. Entries without a sessionId are skipped (no fallback entries).
function mergeRecentConversations(currentEntries, incomingEntries) {
  const currentList = Array.isArray(currentEntries) ? currentEntries : [];
  if (!Array.isArray(incomingEntries)) return currentList;

  const bySessionId = new Map();
  const order = [];
  for (const entry of currentList) {
    const sessionId = entry && typeof entry === "object" ? String(entry.sessionId || "") : "";
    if (!sessionId || bySessionId.has(sessionId)) continue;
    bySessionId.set(sessionId, { ...entry, sessionId });
    order.push(sessionId);
  }

  for (const entry of incomingEntries) {
    const sessionId = entry && typeof entry === "object" ? String(entry.sessionId || "") : "";
    if (!sessionId) continue;
    const existing = bySessionId.get(sessionId);
    const mergedEntry = { ...(existing || { sessionId }) };
    for (const [field, value] of Object.entries(entry)) {
      if (
        field === "sessionId" ||
        field === "appendTurn" ||
        field === "completeTurn" ||
        field === "turns" ||
        value === undefined
      ) {
        continue;
      }
      const snippetCap = CONVERSATION_SNIPPET_FIELDS[field];
      if (snippetCap !== undefined) {
        const snippet = String(value ?? "").slice(0, snippetCap);
        if (!snippet.trim() && mergedEntry[field]) continue;
        mergedEntry[field] = snippet;
      } else {
        mergedEntry[field] = value;
      }
    }
    const nextTurns = applyTurnEvents(existing?.turns, existing, entry);
    if (nextTurns.length > 0) {
      mergedEntry.turns = nextTurns;
    } else if (mergedEntry.promptSnippet || mergedEntry.outcomeSnippet) {
      const seeded = normalizeTurnEntry(mergedEntry);
      if (seeded) mergedEntry.turns = [seeded];
    }
    bySessionId.set(sessionId, mergedEntry);
    const existingIndex = order.indexOf(sessionId);
    if (existingIndex >= 0) order.splice(existingIndex, 1);
    order.unshift(sessionId);
  }

  return order
    .slice(0, CONVERSATION_LIMITS.maxConversations)
    .map((sessionId) => bySessionId.get(sessionId));
}

export function savePersistedState(workspaceRoot, partial, options = {}) {
  const current = loadPersistedState(workspaceRoot);
  const { appendSessionlessTurn, completeSessionlessTurn, ...cleanPartial } = partial || {};
  let nextSessionlessTurns = Array.isArray(current.sessionlessTurns) ? current.sessionlessTurns : [];
  if (Array.isArray(cleanPartial.sessionlessTurns)) {
    nextSessionlessTurns = cleanPartial.sessionlessTurns.map(normalizeTurnEntry).filter(Boolean);
  } else if (appendSessionlessTurn || completeSessionlessTurn) {
    nextSessionlessTurns = applyTurnEvents(nextSessionlessTurns, null, {
      appendTurn: appendSessionlessTurn,
      completeTurn: completeSessionlessTurn
    });
  }
  const merged = {
    ...current,
    ...cleanPartial,
    storyOverrides: {
      ...(current.storyOverrides || {}),
      ...(cleanPartial.storyOverrides || {})
    },
    taskQueue: cleanPartial.taskQueue
      ? {
          ...(current.taskQueue || {}),
          ...cleanPartial.taskQueue
        }
      : current.taskQueue || createDefaultTaskQueueState(),
    recentConversations: mergeRecentConversations(current.recentConversations, cleanPartial.recentConversations),
    sessionlessTurns: nextSessionlessTurns.slice(-CONVERSATION_LIMITS.maxTurnsPerConversation)
  };
  // OQ-F: keys listed in options.replaceKeys are replaced wholesale with the
  // partial's value (explicit clear/replace). Every other caller keeps the
  // default field-preserving merge semantics above.
  const replaceKeys = Array.isArray(options.replaceKeys) ? options.replaceKeys : [];
  for (const key of replaceKeys) {
    if (typeof key === "string" && Object.prototype.hasOwnProperty.call(partial, key)) {
      merged[key] = partial[key];
    }
  }
  merged.updatedAt = new Date().toISOString();
  const file = getStateFilePath(workspaceRoot, { ensureDir: true });
  const json = JSON.stringify(merged, null, 2);
  const tmpFile = `${file}.tmp.${process.pid}.${Date.now()}`;
  try {
    writeFileSync(tmpFile, json, "utf8");
    renameSync(tmpFile, file);
  } catch {
    try { unlinkSync(tmpFile); } catch {}
    writeFileSync(file, json, "utf8");
  }
  return merged;
}

const STORY_OVERRIDE_KEY_RE = /^[^#\s]+#[^#\s]+$/;
const ALLOWED_STORY_STATUS_INPUTS = new Set([
  "done",
  "complete",
  "completed",
  "passed",
  "verified",
  "closed",
  "built",
  "blocked",
  "dropped",
  "in-review",
  "review",
  "testing",
  "qa",
  "in-progress",
  "active",
  "doing",
  "started",
  "wip",
  "ready-for-dev",
  "ready",
  "backlog"
]);

export function updateAdvisorState(workspaceRoot, args = {}) {
  const now = new Date().toISOString();
  const current = loadPersistedState(workspaceRoot);

  const storyOverrides = {};
  if (Array.isArray(args.storyStatusUpdates)) {
    for (const item of args.storyStatusUpdates) {
      const overrideKey = String(item?.overrideKey || "").trim();
      const rawStatus = String(item?.status || "").toLowerCase().trim();
      if (!STORY_OVERRIDE_KEY_RE.test(overrideKey) || !ALLOWED_STORY_STATUS_INPUTS.has(rawStatus)) {
        continue;
      }
      if (
        overrideKey.startsWith("__proto__#") ||
        overrideKey.startsWith("constructor#") ||
        overrideKey.startsWith("prototype#")
      ) {
        continue;
      }
      storyOverrides[overrideKey] = {
        status: normalizeStatus(rawStatus),
        reason: item.reason || "Verified by ZCode AI Companion",
        updatedAt: now
      };
    }
  }

  const hasHeadline = typeof args.headline === "string" && args.headline.trim().length > 0;
  const hasTurnSummary = typeof args.turnSummary === "string" && args.turnSummary.trim().length > 0;
  const hasRecommendations = Array.isArray(args.recommendations);
  // AD-18: optional plain-language focus override rides on agentAdvisorOverride
  // (additive fields) so existing workflow/queue staleness applies automatically.
  const hasFocusSummary = typeof args.focusSummary === "string" && args.focusSummary.trim().length > 0;
  const focusSessionId = typeof args.sessionId === "string" ? args.sessionId.trim() : "";
  let nextAdvisorOverride;
  if (hasHeadline || hasTurnSummary || hasRecommendations || hasFocusSummary) {
    const existingOverride =
      current.agentAdvisorOverride && typeof current.agentAdvisorOverride === "object"
        ? current.agentAdvisorOverride
        : {};
    nextAdvisorOverride = {
      ...existingOverride,
      ...(hasHeadline ? { headline: args.headline } : {}),
      ...(hasTurnSummary ? { turnSummary: args.turnSummary } : {}),
      ...(hasRecommendations ? { recommendations: args.recommendations } : {}),
      ...(hasFocusSummary
        ? {
            focusSummary: args.focusSummary.trim(),
            focusSummarySource: "advisor-override",
            // A replacement focusSummary without a sessionId must not inherit
            // the previous conversation binding via the existingOverride spread.
            focusSummarySessionId: focusSessionId || null
          }
        : {}),
      updatedAt: now
    };
  }

  let hostModels = null;
  if (Array.isArray(args.hostModels)) {
    hostModels = mergeHostModelCatalogs(current.hostModels || [], args.hostModels);
  }

  savePersistedState(workspaceRoot, {
    ...(nextAdvisorOverride ? { agentAdvisorOverride: nextAdvisorOverride } : {}),
    storyOverrides,
    ...(hostModels !== null ? { hostModels } : {}),
    // AD-18: upsert a conversation entry only when a sessionId is provided —
    // never create fallback dated entries (one chat must not occupy two slots).
    ...(focusSessionId
      ? { recentConversations: [{ sessionId: focusSessionId, updatedAt: now }] }
      : {}),
    lastTurnAnalyzedAt: now
  });

  return scanBmadWorkspace(workspaceRoot);
}

// ---------------------------------------------------------------------------
// Shared story-evidence helpers (Story 3.5 refactor sweep).
// Both scan paths — v7 tickets.toml entries and v6 sprint-status.yaml keys —
// resolve a story's implementation report and evaluate its smart status with
// the exact same deterministic evidence rules (C12), so the logic lives once.
// ---------------------------------------------------------------------------

function matchStoryImplementationReport(implReportFiles, storyRef, trackers) {
  const { v6Key, epicNum, storyNum, containerSuffix } = storyRef;
  const reportCandidate =
    implReportFiles.find((rf) => {
      if (rf.name.includes(v6Key) || rf.name.includes(`story-${epicNum}-${storyNum}`) || rf.name.includes(`plan-${epicNum}-${storyNum}`)) {
        return true;
      }
      const fm = parseFrontmatter(safeReadText(rf.fullPath, 1500));
      return (
        (fm.ticket !== undefined && Number(fm.ticket) === Number(storyNum) && (!fm.container || String(fm.container).endsWith(containerSuffix))) ||
        fm.v6_key === v6Key ||
        fm.story === `${epicNum}.${storyNum}`
      );
    }) || null;
  const reportSummary = reportCandidate ? parseTestReportSummary(safeReadText(reportCandidate.fullPath, SCAN_LIMITS.heuristicReadBytes)) : null;
  if (reportCandidate) {
    trackers.matchedReportFiles.add(`${reportCandidate.dir}::${reportCandidate.name}`);
    if (reportSummary && reportSummary.failed > 0) {
      trackers.failingReports.push({
        name: reportCandidate.name,
        relPath: reportCandidate.relPath,
        failedTestsCount: reportSummary.failed,
        passedTestsCount: reportSummary.passed,
        totalTestsCount: reportSummary.total,
        failingSuiteName: reportSummary.failingSuiteName
      });
    }
  }
  return { reportCandidate, reportSummary };
}

function evaluateStorySmartStatus({
  declaredStatus,
  override,
  planStatus = null,
  planCandidateName = "",
  planEvidence,
  reportCandidate,
  reportSummary,
  retroEvidence
}) {
  if (override) {
    const smartStatus = normalizeStatus(override.status);
    return {
      smartStatus,
      smartEvidence: override.reason || "Updated by BMAD AI Companion",
      aiReconciled: smartStatus !== declaredStatus
    };
  }
  if (declaredStatus === "dropped" || planStatus === "dropped") {
    return {
      smartStatus: "dropped",
      smartEvidence: null,
      aiReconciled: declaredStatus !== "dropped"
    };
  }
  // AD-24 §3: `built` stays awaiting sign-off and is never auto-promoted to `done`
  // by passing test reports or epic retrospectives without explicit sign-off.
  if (declaredStatus === "built" || planStatus === "built") {
    if (reportCandidate && reportSummary && reportSummary.failed > 0) {
      return {
        smartStatus: "review",
        smartEvidence: `Implementation report (${reportCandidate.name}) detected ${reportSummary.failed} test failure(s).`,
        aiReconciled: true
      };
    }
    return {
      smartStatus: "built",
      smartEvidence:
        planStatus === "built" && declaredStatus !== "built"
          ? `Story plan (${planCandidateName}) marks story 'built' (awaiting sign-off).`
          : null,
      aiReconciled: declaredStatus !== "built"
    };
  }
  if (declaredStatus === "blocked" || planStatus === "blocked") {
    return {
      smartStatus: "blocked",
      smartEvidence:
        planStatus === "blocked" && declaredStatus !== "blocked"
          ? `Story plan (${planCandidateName}) marks story 'blocked'.`
          : null,
      aiReconciled: declaredStatus !== "blocked"
    };
  }
  if (declaredStatus !== "done" && planEvidence) {
    return { smartStatus: "done", smartEvidence: planEvidence, aiReconciled: true };
  }
  if (reportCandidate && reportSummary && reportSummary.found && reportSummary.failed === 0) {
    return {
      smartStatus: "done",
      smartEvidence: `Passing implementation report (${reportCandidate.name}) confirms 0 test failures.`,
      aiReconciled: declaredStatus !== "done"
    };
  }
  if (reportCandidate && reportSummary && reportSummary.failed > 0) {
    return {
      smartStatus: "review",
      smartEvidence: `Implementation report (${reportCandidate.name}) detected ${reportSummary.failed} test failure(s).`,
      aiReconciled: true
    };
  }
  if (declaredStatus !== "done" && retroEvidence) {
    return { smartStatus: "done", smartEvidence: retroEvidence, aiReconciled: true };
  }
  return { smartStatus: declaredStatus, smartEvidence: null, aiReconciled: false };
}

function isSubPath(root, target) {
  const rel = relative(resolve(root), resolve(target));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function scanBmadWorkspace(workspaceRoot, { homeDir } = {}) {
  const scanStart = performance.now();
  const rootsInfo = resolveBmadRoots(workspaceRoot);
  const moduleCatalog = discoverModuleCatalog(workspaceRoot, {
    homeDir,
    bmadRoots: rootsInfo.bmadRoots,
    effectiveRoot: rootsInfo.effectiveRoot
  });
  const isV7 = moduleCatalog.isV7;
  const configDefaults = {};
  for (const m of moduleCatalog.modules || []) {
    if (m.configDefaults && Object.keys(m.configDefaults).length) configDefaults.modules = { ...(configDefaults.modules || {}), [m.code]: m.configDefaults };
  }
  const v7Config = isV7 && rootsInfo.bmadRoots.length ? resolveBmadConfig(rootsInfo, { configDefaults }) : null;
  const bmadOutputDir = v7Config ? v7Config.outputFolder : join(workspaceRoot, "_bmad-output");
  const docsDir = join(workspaceRoot, "docs");
  const authorizedRoots = resolveAuthorizedRoots(rootsInfo, bmadOutputDir);
  const relBase = isSubPath(workspaceRoot, bmadOutputDir)
    ? workspaceRoot
    : authorizedRoots.find((r) => isSubPath(r, bmadOutputDir)) || rootsInfo.effectiveRoot;
  const activeInitiative = v7Config?.activeInitiative || "";
  const isV7Tree = Boolean(v7Config);
  const inOtherInitiative = (fullPath) => {
    if (!activeInitiative) return false;
    const relOut = relative(bmadOutputDir, fullPath).replace(/\\/g, "/");
    if (relOut.startsWith("..")) return false;
    if (/^(?:initiative-|program-|epic-)/.test(relOut)) {
      return !(relOut === activeInitiative || relOut.startsWith(`${activeInitiative}/`));
    }
    return false;
  };
  const outputFiles = walkFiles(bmadOutputDir, relBase, SCAN_LIMITS.maxDepth, 0, [], inOtherInitiative).filter(
    (f) => !inOtherInitiative(f.fullPath)
  );
  const docFiles = walkFiles(docsDir, workspaceRoot, SCAN_LIMITS.maxDepth);
  const git = runGitInfo(workspaceRoot);
  const persisted = loadPersistedState(workspaceRoot);
  const { projectName, techStack } = detectWorkspaceProfile(workspaceRoot, v7Config?.projectName || "");
  const { models: availableModels, providerState } = discoverConfiguredModels(persisted.hostModels || null);
  applyModelHealthFromQueue(availableModels, persisted.taskQueue?.items);

  const allDiscoveredFiles = [...outputFiles, ...docFiles];
  const sprintStatusFile = allDiscoveredFiles.find((f) => f.name === "sprint-status.yaml" || f.name === "sprint-status.yml");
  const sprintStatusMap = sprintStatusFile ? parseSprintStatusYaml(safeReadText(sprintStatusFile.fullPath)) : {};

  const epicsMdFile = allDiscoveredFiles.find((f) => f.name === "epics.md");
  const parsedEpicsMd = epicsMdFile ? parseEpicsMarkdown(safeReadText(epicsMdFile.fullPath)) : { epicTitles: {}, storyDetails: {} };

  const implReportFiles = outputFiles.filter(
    (f) => f.relPath.includes("implementation-artifacts/") && /^(?:rapport-|report-|implementation-)/i.test(f.name) && f.name.endsWith(".md")
  );
  const defectLedgerFiles = outputFiles.filter(
    (f) =>
      (f.name.includes("journal-defauts") || f.name.includes("defect") || f.name === "deferred-work.md") &&
      f.name.endsWith(".md")
  );

  const initiatives = [];
  const epics = [];
  const allStories = [];
  const matchedReportFiles = new Set();
  const failingReports = [];

  // 1. Parse BMAD v7 4-altitude fractal tree: program-*, initiative-*, standalone epic-*, and backlog/
  const { containers: v7Containers, backlogDir } = discoverV7Containers(bmadOutputDir, activeInitiative);

  function scanEpicNode(spec, epicFolder, initObj, { containerType = "initiative", programId = null, childInitiativeId = null, subEntries = [], initPlanFiles = [], initFilePrefix = "" } = {}) {
    const epicMdFile = join(epicFolder, `${spec.slug}.md`);
    const epicMd = safeReadText(epicMdFile);
    const epicMeta = parseTypedFrontmatter(epicMd);
    const retroInFolder = existsSync(epicFolder)
      ? readdirSync(epicFolder).find((n) => n.endsWith("-retrospective.md"))
      : null;
    const retroInInit = subEntries.find(
      (e) => e.isFile() && e.name.endsWith("-retrospective.md") && spec.slug.includes(e.name.replace("-retrospective.md", ""))
    );
    const hasRetrospective = Boolean(retroInFolder || retroInInit);

    const epicTicketsPath = existsSync(join(epicFolder, "tickets", "tickets.toml"))
      ? join(epicFolder, "tickets", "tickets.toml")
      : join(epicFolder, "tickets.toml");
    const epicTickets = safeReadText(epicTicketsPath);
    const parsedEpicToml = parseV7TicketsToml(epicTickets);
    const tomlEntries = parsedEpicToml.ok ? parsedEpicToml.entries : parseTomlBlocks(epicTickets, "entry");
    const epicTicketsDir = join(epicFolder, "tickets");
    const isTicketMd = (n) => n.endsWith(".md") && n !== `${spec.slug}.md` && !n.endsWith("-retrospective.md");
    const rawFolderFiles = [
      ...(existsSync(epicFolder)
        ? readdirSync(epicFolder)
            .filter((n) => isTicketMd(n) && (n.startsWith("story-") || n.startsWith("spike-") || n.startsWith("bug-") || n.startsWith("plan-") || n.endsWith("-plan.md")))
            .map((n) => ({ dir: epicFolder, name: n }))
        : []),
      ...(existsSync(epicTicketsDir)
        ? readdirSync(epicTicketsDir)
            .filter((n) => isTicketMd(n) && (n.startsWith("story-") || n.startsWith("spike-") || n.startsWith("bug-") || n.startsWith("plan-") || n.endsWith("-plan.md")))
            .map((n) => ({ dir: epicTicketsDir, name: n }))
        : [])
    ];
    const { leafFiles, planFiles: folderPlanFiles } = partitionEpicFiles(rawFolderFiles, safeReadText);
    const candidatePlanFiles = [...folderPlanFiles, ...initPlanFiles];

    const epicStories = [];
    const matchedPlanKeys = new Set();
    const matchedLeafKeys = new Set();

    for (const entry of tomlEntries) {
      const v6Key = entry.v6_key || `${spec.num}-${entry.id}`;
      const leafCandidate = matchLeafForEntry(entry, leafFiles, matchedLeafKeys);
      if (leafCandidate) matchedLeafKeys.add(`${leafCandidate.dir}::${leafCandidate.name}`);

      const planCandidate = matchPlanForEntry(
        entry,
        leafCandidate,
        candidatePlanFiles,
        matchedPlanKeys,
        spec,
        [epicFolder, epicTicketsDir]
      );
      if (planCandidate) matchedPlanKeys.add(`${planCandidate.dir}::${planCandidate.name}`);

      const leafMeta = leafCandidate?.fm || {};
      const planMeta = planCandidate?.fm || {};
      const planStatusRaw = planMeta.status ? String(planMeta.status) : "";
      const leafStatusRaw = leafMeta.status ? String(leafMeta.status) : "";
      const trackerRaw = entry.status || sprintStatusMap[v6Key] || (isV7Tree ? planStatusRaw || leafStatusRaw : "") || "backlog";
      const declaredStatus = normalizeStatus(trackerRaw);
      const planStatus = planStatusRaw ? normalizeStatus(planStatusRaw) : leafStatusRaw ? normalizeStatus(leafStatusRaw) : null;
      const reviewFindings = planCandidate
        ? parseCodeReviewBlock("", join(planCandidate.dir, planCandidate.name), SCAN_LIMITS.heuristicReadBytes)
        : parseCodeReviewBlock("");

      const { reportCandidate, reportSummary } = matchStoryImplementationReport(
        implReportFiles,
        { v6Key, epicNum: spec.num, storyNum: entry.id, containerSuffix: spec.slug },
        { matchedReportFiles, failingReports }
      );

      const overrideKey = `${spec.slug}#${entry.id}`;
      const retroEvidence = hasRetrospective
        ? normalizeStatus(epicMeta.status) === "done"
          ? `Marked '${trackerRaw}' in tracker, but parent epic is 'done' with completed retrospective.`
          : `Marked '${trackerRaw}' in tracker, but parent epic has completed retrospective.`
        : null;
      const evidenceSourceName = planStatusRaw && planCandidate ? planCandidate.name : leafCandidate?.name || "";
      const { smartStatus, smartEvidence, aiReconciled } = evaluateStorySmartStatus({
        declaredStatus,
        override: persisted.storyOverrides ? persisted.storyOverrides[overrideKey] : null,
        planStatus,
        planCandidateName: evidenceSourceName,
        planEvidence: planStatus === "done" ? `Story plan (${evidenceSourceName}) confirms '${planStatusRaw || leafStatusRaw}'.` : null,
        reportCandidate,
        reportSummary,
        retroEvidence
      });

      const entryAfter =
        leafMeta.after !== undefined
          ? Array.isArray(leafMeta.after)
            ? leafMeta.after
            : leafMeta.after
              ? [leafMeta.after]
              : []
          : Array.isArray(entry.after)
            ? entry.after
            : entry.after
              ? [entry.after]
              : [];
      const entryHitl =
        leafMeta.hitl !== undefined
          ? leafMeta.hitl === true || String(leafMeta.hitl).toLowerCase() === "true"
          : entry.hitl === true || String(entry.hitl).toLowerCase() === "true";
      const entryTrackerId = String(leafMeta.tracker_id || planMeta.tracker_id || entry.tracker_id || "");
      const entryTrackerStatus = String(leafMeta.tracker_status || planMeta.tracker_status || entry.tracker_status || "").toLowerCase();
      const blockedAt = String(planMeta.blocked_at || leafMeta.blocked_at || "");
      const blockedReason = String(planMeta.blocked_reason || leafMeta.blocked_reason || "");

      const targetSkill = smartStatus === "done" ? "/bmad-code-review" : smartStatus === "built" ? "/bmad-walkthrough" : "/bmad-build-auto";
      const storyObj = {
        id: `${spec.num}.${entry.id}`,
        entryId: entry.id,
        key: v6Key,
        overrideKey,
        epicSlug: spec.slug,
        epicTitle: epicMeta.title || spec.title,
        containerType,
        ...(programId ? { programId } : {}),
        ...(childInitiativeId ? { childInitiativeId } : {}),
        title: leafMeta.title || entry.title || v6Key,
        description: entry.description || "",
        verify: entry.verify || "",
        covers: Array.isArray(leafMeta.covers)
          ? leafMeta.covers
          : Array.isArray(entry.covers)
            ? entry.covers
            : entry.covers
              ? [entry.covers]
              : [],
        declaredStatus,
        smartStatus,
        rawStatus: trackerRaw,
        lifecycleState: statusToLifecycleState(smartStatus),
        awaitingSignOff: smartStatus === "built",
        after: entryAfter,
        blocks: [],
        waitingOn: [],
        isBlocked: smartStatus === "blocked" || Boolean(blockedAt),
        blockedAt,
        blockedReason,
        hitl: entryHitl,
        trackerId: entryTrackerId,
        trackerStatus: entryTrackerStatus,
        reviewFindings,
        leafStem: leafCandidate ? leafCandidate.name.replace(/\.md$/i, "") : null,
        leafPath: leafCandidate ? relative(relBase, join(leafCandidate.dir, leafCandidate.name)).replace(/\\/g, "/") : null,
        aiReconciled,
        smartEvidence,
        smartReason: smartEvidence,
        planPath: planCandidate ? relative(relBase, join(planCandidate.dir, planCandidate.name)).replace(/\\/g, "/") : null,
        recommendedModel: recommendModelForBmadSkill(targetSkill, availableModels)
      };
      epicStories.push(storyObj);
      allStories.push(storyObj);
    }

    // Unlisted leaf files (e.g., backlog/ leaves or standalone story-*.md without [[entry]])
    for (const lf of leafFiles) {
      if (matchedLeafKeys.has(`${lf.dir}::${lf.name}`)) continue;
      const leafStem = lf.name.replace(/\.md$/i, "");
      const leafId = lf.fm?.id !== undefined && lf.fm?.id !== null && String(lf.fm.id).trim() !== "" ? lf.fm.id : null;
      const pairedPlan = candidatePlanFiles.find((pf) => {
        if (matchedPlanKeys.has(`${pf.dir}::${pf.name}`)) return false;
        const t = pf.fm?.ticket !== undefined && pf.fm?.ticket !== null ? String(pf.fm.ticket).trim() : "";
        if (t && (t === leafStem || (leafId !== null && t === String(leafId).trim()))) return true;
        return pf.dir === lf.dir && pf.name === `${leafStem}-plan.md`;
      }) || null;
      if (pairedPlan) matchedPlanKeys.add(`${pairedPlan.dir}::${pairedPlan.name}`);

      const planMeta = pairedPlan?.fm || {};
      const leafMeta = lf.fm || {};
      const rawSt = planMeta.status || leafMeta.status || "backlog";
      const declaredStatus = normalizeStatus(rawSt);
      const overrideId = leafId !== null ? String(leafId) : leafStem;
      const overrideKey = `${spec.slug}#${overrideId}`;
      const reviewFindings = pairedPlan
        ? parseCodeReviewBlock("", join(pairedPlan.dir, pairedPlan.name), SCAN_LIMITS.heuristicReadBytes)
        : parseCodeReviewBlock("");
      const { smartStatus, smartEvidence, aiReconciled } = evaluateStorySmartStatus({
        declaredStatus,
        override: persisted.storyOverrides ? persisted.storyOverrides[overrideKey] : null,
        planStatus: planMeta.status ? normalizeStatus(planMeta.status) : null,
        planCandidateName: pairedPlan?.name || lf.name,
        planEvidence: null,
        reportCandidate: null,
        reportSummary: null,
        retroEvidence: null
      });
      const leafAfter = Array.isArray(leafMeta.after) ? leafMeta.after : leafMeta.after ? [leafMeta.after] : [];
      const blockedAt = String(planMeta.blocked_at || leafMeta.blocked_at || "");
      const blockedReason = String(planMeta.blocked_reason || leafMeta.blocked_reason || "");
      const targetSkill = smartStatus === "done" ? "/bmad-code-review" : smartStatus === "built" ? "/bmad-walkthrough" : "/bmad-build-auto";
      const leafRel = relative(relBase, join(lf.dir, lf.name)).replace(/\\/g, "/");
      const planRel = pairedPlan ? relative(relBase, join(pairedPlan.dir, pairedPlan.name)).replace(/\\/g, "/") : leafRel;

      const storyObj = {
        id: leafId !== null ? `${spec.num}.${leafId}` : `${spec.num}.${epicStories.length + 1}`,
        entryId: leafId ?? leafStem,
        key: `${spec.slug}/${leafStem}`,
        overrideKey,
        epicSlug: spec.slug,
        epicTitle: epicMeta.title || spec.title,
        containerType,
        ...(programId ? { programId } : {}),
        ...(childInitiativeId ? { childInitiativeId } : {}),
        title: leafMeta.title || lf.name.replace(/^(story|spike|bug)-|\.md$/gi, "").replace(/-/g, " "),
        description: "",
        verify: "",
        covers: Array.isArray(leafMeta.covers) ? leafMeta.covers : [],
        declaredStatus,
        smartStatus,
        rawStatus: String(rawSt),
        lifecycleState: statusToLifecycleState(smartStatus),
        awaitingSignOff: smartStatus === "built",
        after: leafAfter,
        blocks: [],
        waitingOn: [],
        isBlocked: smartStatus === "blocked" || Boolean(blockedAt),
        blockedAt,
        blockedReason,
        hitl: leafMeta.hitl === true || String(leafMeta.hitl).toLowerCase() === "true",
        trackerId: String(leafMeta.tracker_id || planMeta.tracker_id || ""),
        trackerStatus: String(leafMeta.tracker_status || planMeta.tracker_status || "").toLowerCase(),
        reviewFindings,
        leafStem,
        leafPath: leafRel,
        aiReconciled,
        smartEvidence,
        smartReason: smartEvidence,
        planPath: planRel,
        recommendedModel: recommendModelForBmadSkill(targetSkill, availableModels)
      };
      epicStories.push(storyObj);
      allStories.push(storyObj);
    }

    // Remaining standalone plan files (legacy plans without [[entry]] or leaf file)
    for (const pf of folderPlanFiles) {
      if (matchedPlanKeys.has(`${pf.dir}::${pf.name}`)) continue;
      const fm = pf.fm || parseFrontmatter(safeReadText(join(pf.dir, pf.name), 2000));
      const rawSt = fm.status || "done";
      const st = normalizeStatus(rawSt);
      const reviewFindings = parseCodeReviewBlock("", join(pf.dir, pf.name), SCAN_LIMITS.heuristicReadBytes);
      const targetSkill = st === "done" ? "/bmad-code-review" : st === "built" ? "/bmad-walkthrough" : "/bmad-build-auto";
      const blockedAt = String(fm.blocked_at || "");
      const blockedReason = String(fm.blocked_reason || "");
      const storyObj = {
        id: `${spec.num}.${epicStories.length + 1}`,
        entryId: epicStories.length + 1,
        key: pf.name.replace(/\.md$/, ""),
        overrideKey: `${spec.slug}#${pf.name}`,
        epicSlug: spec.slug,
        epicTitle: epicMeta.title || spec.title,
        containerType,
        ...(programId ? { programId } : {}),
        ...(childInitiativeId ? { childInitiativeId } : {}),
        title: fm.title || pf.name.replace(/^story-|^plan-|-plan\.md$|\.md$/g, "").replace(/-/g, " "),
        description: "",
        verify: "",
        covers: Array.isArray(fm.covers) ? fm.covers : [],
        declaredStatus: st,
        smartStatus: st,
        rawStatus: String(rawSt),
        lifecycleState: statusToLifecycleState(st),
        awaitingSignOff: st === "built",
        after: Array.isArray(fm.after) ? fm.after : [],
        blocks: [],
        waitingOn: [],
        isBlocked: st === "blocked" || Boolean(blockedAt),
        blockedAt,
        blockedReason,
        hitl: fm.hitl === true || String(fm.hitl).toLowerCase() === "true",
        trackerId: String(fm.tracker_id || ""),
        trackerStatus: String(fm.tracker_status || "").toLowerCase(),
        reviewFindings,
        leafStem: null,
        leafPath: null,
        aiReconciled: false,
        smartEvidence: null,
        smartReason: null,
        planPath: relative(relBase, join(pf.dir, pf.name)).replace(/\\/g, "/"),
        recommendedModel: recommendModelForBmadSkill(targetSkill, availableModels)
      };
      epicStories.push(storyObj);
      allStories.push(storyObj);
    }

    const doneDeclared = epicStories.filter((s) => s.declaredStatus === "done").length;
    const doneSmart = epicStories.filter((s) => s.smartStatus === "done").length;
    const total = epicStories.length || 1;
    const epicDeclaredStatus = normalizeStatus(sprintStatusMap[`epic-${spec.num}`] || epicMeta.status || "in-progress");
    const epicSmartStatus =
      doneSmart === epicStories.length && epicStories.length > 0
        ? "done"
        : normalizeStatus(epicMeta.status || epicDeclaredStatus);

    const epicRefined = epicMeta.refined !== false && spec.refined !== false;
    const epicAfter = Array.isArray(epicMeta.after)
      ? epicMeta.after
      : Array.isArray(spec.after)
        ? spec.after
        : [];

    const epicObj = {
      id: containerType === "epic" && !spec.explicitId ? spec.slug : `epic-${spec.num}`,
      number: spec.num,
      slug: spec.slug,
      initiativeId: initObj ? initObj.id : "standalone",
      containerType,
      ...(programId ? { programId } : {}),
      ...(childInitiativeId ? { childInitiativeId } : {}),
      title: epicMeta.title || spec.title,
      declaredStatus: epicDeclaredStatus,
      smartStatus: epicSmartStatus,
      refined: epicRefined,
      after: epicAfter,
      blocks: [],
      waitingOn: [],
      isBlocked: false,
      trackerId: String(epicMeta.tracker_id || ""),
      trackerStatus: String(epicMeta.tracker_status || "").toLowerCase(),
      covers: Array.isArray(epicMeta.covers) ? epicMeta.covers : spec.covers,
      hasRetrospective,
      relPath: existsSync(epicMdFile) ? relative(relBase, epicMdFile).replace(/\\/g, "/") : null,
      declaredProgressPct: Math.round((doneDeclared / total) * 100),
      smartProgressPct: Math.round((doneSmart / total) * 100),
      stories: epicStories
    };
    epics.push(epicObj);
    if (initObj) initObj.epicIds.push(epicObj.id);
    return epicObj;
  }

  function scanInitiativeFolder(initPath, initObj, { containerType = "initiative", programId = null, childInitiativeId = null } = {}) {
    const nestedTicketsDir = join(initPath, "tickets");
    const initTicketsTomlPath = existsSync(join(nestedTicketsDir, "tickets.toml"))
      ? join(nestedTicketsDir, "tickets.toml")
      : join(initPath, "tickets.toml");
    const initTicketsToml = safeReadText(initTicketsTomlPath);
    const parsedInitToml = parseV7TicketsToml(initTicketsToml);
    const tomlEpics = parsedInitToml.ok ? parsedInitToml.epics : parseTomlBlocks(initTicketsToml, "epic");

    const subEntries = existsSync(initPath) ? readdirSync(initPath, { withFileTypes: true }) : [];
    const nestedEntries = existsSync(nestedTicketsDir) ? readdirSync(nestedTicketsDir, { withFileTypes: true }) : [];
    const epicDirs = [
      ...subEntries.filter((e) => e.isDirectory() && e.name.startsWith("epic-")),
      ...nestedEntries.filter((e) => e.isDirectory() && e.name.startsWith("epic-"))
    ];

    if (tomlEpics.length > 0 || epicDirs.length > 0) {
      const seenSlugs = new Set();
      const orderedEpicSpecs = [];
      for (const te of tomlEpics) {
        seenSlugs.add(te.slug);
        orderedEpicSpecs.push({
          num: te.id,
          slug: te.slug,
          title: te.title || te.slug,
          covers: Array.isArray(te.covers) ? te.covers : [],
          after: Array.isArray(te.after) ? te.after : [],
          refined: te.refined !== false && te.refine !== false
        });
      }
      for (const ed of epicDirs) {
        if (!seenSlugs.has(ed.name)) {
          seenSlugs.add(ed.name);
          orderedEpicSpecs.push({
            num: orderedEpicSpecs.length + 1,
            slug: ed.name,
            title: ed.name.replace(/^epic-/, "").replace(/-/g, " "),
            covers: [],
            after: [],
            refined: true
          });
        }
      }

      const initPlanFiles = subEntries
        .filter((e) => e.isFile() && (e.name.startsWith("plan-") || e.name.startsWith("story-")) && e.name.endsWith(".md"))
        .map((e) => {
          const text = safeReadText(join(initPath, e.name), 4000);
          return { dir: initPath, name: e.name, fm: parseTypedFrontmatter(text), text };
        });

      for (const spec of orderedEpicSpecs) {
        const epicFolder = existsSync(join(nestedTicketsDir, spec.slug))
          ? join(nestedTicketsDir, spec.slug)
          : join(initPath, spec.slug);
        scanEpicNode(spec, epicFolder, initObj, {
          containerType,
          programId,
          childInitiativeId,
          subEntries,
          initPlanFiles
        });
      }
    }

    const directRetros = subEntries.filter((e) => e.isFile() && /^epic-\d+.*-retrospective\.md$/.test(e.name));
    if (tomlEpics.length === 0 && epicDirs.length === 0 && directRetros.length > 0) {
      for (const retroEntry of directRetros) {
        const retroPath = join(initPath, retroEntry.name);
        const retroText = safeReadText(retroPath, 8000);
        const headingMatch = /^#\s+(.+)$/m.exec(retroText);
        const slug = retroEntry.name.replace(/-retrospective\.md$/, "");
        const numMatch = /epic-(\d+(?:-\d+)?)/.exec(slug);
        const labelNum = numMatch ? numMatch[1] : String(epics.length + 1);
        const storyObj = {
          id: `${labelNum}.1`,
          key: `${slug}-delivery`,
          overrideKey: `${slug}#1`,
          epicSlug: slug,
          epicTitle: headingMatch ? headingMatch[1] : slug,
          containerType,
          title: headingMatch ? headingMatch[1] : `Delivery & Retrospective (${slug})`,
          description: "Verified via completed BMAD retrospective artifact and git history.",
          verify: "All unit and integration tests passing.",
          covers: [],
          declaredStatus: "done",
          smartStatus: "done",
          rawStatus: "done",
          lifecycleState: "done",
          awaitingSignOff: false,
          after: [],
          blocks: [],
          waitingOn: [],
          isBlocked: false,
          blockedAt: "",
          blockedReason: "",
          hitl: false,
          trackerId: "",
          trackerStatus: "",
          reviewFindings: parseCodeReviewBlock(""),
          aiReconciled: true,
          smartEvidence: `Confirmed via ${retroEntry.name} in ${basename(initPath)}.`,
          smartReason: `Confirmed via ${retroEntry.name} in ${basename(initPath)}.`,
          planPath: relative(relBase, retroPath).replace(/\\/g, "/"),
          recommendedModel: recommendModelForBmadSkill("/bmad-code-review", availableModels)
        };
        allStories.push(storyObj);
        const epicObj = {
          id: slug,
          number: labelNum,
          slug,
          initiativeId: initObj.id,
          containerType,
          title: headingMatch ? headingMatch[1] : slug,
          declaredStatus: "done",
          smartStatus: "done",
          refined: true,
          after: [],
          blocks: [],
          waitingOn: [],
          isBlocked: false,
          trackerId: "",
          trackerStatus: "",
          covers: [],
          hasRetrospective: true,
          relPath: relative(relBase, retroPath).replace(/\\/g, "/"),
          declaredProgressPct: 100,
          smartProgressPct: 100,
          stories: [storyObj]
        };
        epics.push(epicObj);
        initObj.epicIds.push(epicObj.id);
      }
    }
  }

  for (const container of v7Containers) {
    if (container.kind === "program") {
      const progMdPath = join(container.path, `${container.filePrefix}.md`);
      const progMeta = parseTypedFrontmatter(safeReadText(progMdPath));
      const progObj = {
        id: container.id,
        containerType: "program",
        title: progMeta.title || container.id,
        status: normalizeStatus(progMeta.status || "in-progress"),
        rawStatus: progMeta.status || "in-progress",
        refined: progMeta.refined !== false,
        trackerId: String(progMeta.tracker_id || ""),
        trackerStatus: String(progMeta.tracker_status || "").toLowerCase(),
        created: progMeta.created || "",
        relPath: relative(relBase, progMdPath).replace(/\\/g, "/"),
        childInitiatives: (container.childInitiatives || []).map((c) => c.id),
        epicIds: []
      };
      for (const child of container.childInitiatives || []) {
        if (child.path && existsSync(child.path)) {
          scanInitiativeFolder(child.path, progObj, {
            containerType: "program",
            programId: container.id,
            childInitiativeId: child.id
          });
        }
      }
      // Also support direct epic-* under program-*/tickets if present
      scanInitiativeFolder(container.path, progObj, {
        containerType: "program",
        programId: container.id
      });
      initiatives.push(progObj);
      continue;
    }

    if (container.kind === "initiative") {
      const initPath = container.path;
      const initMdPath = join(initPath, `${container.filePrefix}.md`);
      const initMeta = parseTypedFrontmatter(safeReadText(initMdPath));
      const initObj = {
        id: container.id,
        containerType: container.containerType || "initiative",
        ...(container.programId ? { programId: container.programId } : {}),
        title: initMeta.title || container.id,
        status: normalizeStatus(initMeta.status || "in-progress"),
        rawStatus: initMeta.status || "in-progress",
        refined: initMeta.refined !== false,
        trackerId: String(initMeta.tracker_id || ""),
        trackerStatus: String(initMeta.tracker_status || "").toLowerCase(),
        created: initMeta.created || "",
        relPath: relative(relBase, initMdPath).replace(/\\/g, "/"),
        epicIds: []
      };
      scanInitiativeFolder(initPath, initObj, {
        containerType: container.containerType || "initiative",
        programId: container.programId || null
      });
      initiatives.push(initObj);
      continue;
    }

    if (container.kind === "epic") {
      const epicFolder = container.path;
      const epicMeta = parseTypedFrontmatter(safeReadText(join(epicFolder, `${container.filePrefix}.md`)));
      const explicitId = epicMeta.id !== undefined && epicMeta.id !== null && String(epicMeta.id).trim() !== "";
      scanEpicNode(
        {
          num: explicitId ? epicMeta.id : container.id,
          explicitId,
          slug: container.id,
          title: epicMeta.title || container.id.replace(/^epic-/, "").replace(/-/g, " "),
          covers: Array.isArray(epicMeta.covers) ? epicMeta.covers : [],
          after: Array.isArray(epicMeta.after) ? epicMeta.after : [],
          refined: epicMeta.refined !== false
        },
        epicFolder,
        null,
        { containerType: "epic" }
      );
    }
  }

  // Scan backlog/ container if present and non-empty
  if (backlogDir && existsSync(backlogDir)) {
    const rawBacklogFiles = readdirSync(backlogDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".md"))
      .map((e) => ({ dir: backlogDir, name: e.name }));
    if (rawBacklogFiles.length > 0) {
      const backlogCountBefore = allStories.length;
      const backlogEpic = scanEpicNode(
        { num: "backlog", explicitId: true, slug: "backlog", title: "Backlog", covers: [], after: [], refined: true },
        backlogDir,
        null,
        { containerType: "backlog" }
      );
      if (allStories.length === backlogCountBefore) {
        // Empty backlog/ (no story/spike/bug/plan files) — omit cleanly
        epics.pop();
      } else {
        backlogEpic.id = "backlog";
        backlogEpic.number = "backlog";
      }
    }
  }

  // 2. Fallback for standard BMAD v6 workspaces (sprint-status.yaml / epics.md without initiative-* folders)
  if (epics.length === 0 && Object.keys(sprintStatusMap).length > 0) {
    const epicGroups = new Map();
    for (const [key, rawVal] of Object.entries(sprintStatusMap)) {
      if (key.endsWith("-retrospective")) continue;
      const epicMatch = /^epic-(\d+)$/.exec(key);
      if (epicMatch) {
        const num = epicMatch[1];
        if (!epicGroups.has(num)) {
          epicGroups.set(num, { num, rawStatus: rawVal, stories: [] });
        } else {
          epicGroups.get(num).rawStatus = rawVal;
        }
        continue;
      }
      const storyMatch = /^(\d+)-(\d+)-(.+)$/.exec(key);
      if (storyMatch) {
        const [, eNum, sNum, slugPart] = storyMatch;
        if (!epicGroups.has(eNum)) {
          epicGroups.set(eNum, { num: eNum, rawStatus: "in-progress", stories: [] });
        }
        const mdDetail = parsedEpicsMd.storyDetails[`${eNum}-${sNum}`];
        const storyFile = allDiscoveredFiles.find((f) => f.name.includes(key) && f.name.endsWith(".md"));
        const fm = storyFile ? parseFrontmatter(safeReadText(storyFile.fullPath, 2000)) : {};
        const declaredStatus = normalizeStatus(rawVal);
        const fileStatus = fm.status ? normalizeStatus(fm.status) : null;
        const overrideKey = `epic-${eNum}#${sNum}`;

        const { reportCandidate, reportSummary } = matchStoryImplementationReport(
          implReportFiles,
          { v6Key: key, epicNum: eNum, storyNum: sNum, containerSuffix: `epic-${eNum}` },
          { matchedReportFiles, failingReports }
        );

        const hasRetroForEpic = sprintStatusMap[`epic-${eNum}-retrospective`] === "done";
        const { smartStatus, smartEvidence, aiReconciled } = evaluateStorySmartStatus({
          declaredStatus,
          override: persisted.storyOverrides ? persisted.storyOverrides[overrideKey] : null,
          planEvidence: fileStatus === "done" ? `Story file (${storyFile?.name}) indicates '${fm.status}'.` : null,
          reportCandidate,
          reportSummary,
          retroEvidence: hasRetroForEpic ? `Parent epic has completed retrospective in sprint status.` : null
        });
        const targetSkill = smartStatus === "done" ? "/bmad-code-review" : "/bmad-build";

        const storyObj = {
          id: `${eNum}.${sNum}`,
          key,
          overrideKey,
          epicSlug: `epic-${eNum}`,
          epicTitle: parsedEpicsMd.epicTitles[eNum] || `Epic ${eNum}`,
          title: mdDetail?.title || fm.title || slugPart.replace(/-/g, " "),
          description: "",
          verify: "",
          covers: [],
          declaredStatus,
          smartStatus,
          aiReconciled,
          smartEvidence,
          smartReason: smartEvidence,
          planPath: storyFile ? storyFile.relPath : null,
          recommendedModel: recommendModelForBmadSkill(targetSkill, availableModels)
        };
        epicGroups.get(eNum).stories.push(storyObj);
        allStories.push(storyObj);
      }
    }

    for (const [num, grp] of epicGroups.entries()) {
      const doneDec = grp.stories.filter((s) => s.declaredStatus === "done").length;
      const doneSm = grp.stories.filter((s) => s.smartStatus === "done").length;
      const tot = grp.stories.length || 1;
      const hasRetro = sprintStatusMap[`epic-${num}-retrospective`] === "done";
      epics.push({
        id: `epic-${num}`,
        number: Number(num),
        slug: `epic-${num}`,
        initiativeId: "bmad-v6-sprint",
        title: parsedEpicsMd.epicTitles[num] || `Epic ${num}`,
        declaredStatus: normalizeStatus(grp.rawStatus),
        smartStatus: doneSm === grp.stories.length && grp.stories.length > 0 ? "done" : normalizeStatus(grp.rawStatus),
        covers: [],
        hasRetrospective: hasRetro,
        relPath: sprintStatusFile ? sprintStatusFile.relPath : null,
        declaredProgressPct: Math.round((doneDec / tot) * 100),
        smartProgressPct: Math.round((doneSm / tot) * 100),
        stories: grp.stories
      });
    }
  }

  // 3. Dynamically surface standalone implementation reports in _bmad-output/implementation-artifacts
  const smartInsights = [];
  for (const repFile of implReportFiles) {
    if (matchedReportFiles.has(`${repFile.dir}::${repFile.name}`)) continue;

    const repText = safeReadText(repFile.fullPath, SCAN_LIMITS.heuristicReadBytes);
    const titleMatch = /^#\s+(.+)$/m.exec(repText);
    const reportTitle = titleMatch ? titleMatch[1].trim() : repFile.name.replace(/\.md$/, "");

    const summary = parseTestReportSummary(repText);
    const failedTestsCount = summary.failed;
    const passedTestsCount = summary.passed;
    const totalTestsCount = summary.total;
    const failingSuiteName = summary.failingSuiteName;

    if (failedTestsCount === 0) {
      const repStory = {
        id: `IMP.1`,
        key: `${repFile.name}-delivery`,
        overrideKey: `${repFile.name}#1`,
        epicSlug: `epic-${repFile.name.replace(/\.md$/, "")}`,
        epicTitle: reportTitle,
        title: `Implementation & Delivery: ${reportTitle}`,
        description: summary.found
          ? `Verified build and test baseline (${passedTestsCount}/${totalTestsCount} tests passing).`
          : `Documented in ${repFile.relPath}.`,
        verify: "Clean build with 0 errors and 0 warnings.",
        covers: [],
        declaredStatus: "done",
        smartStatus: "done",
        aiReconciled: true,
        smartEvidence: `Verified via implementation report ${repFile.relPath}.`,
        smartReason: `Verified via implementation report ${repFile.relPath}.`,
        planPath: repFile.relPath,
        recommendedModel: recommendModelForBmadSkill("/bmad-code-review", availableModels)
      };
      allStories.push(repStory);
      epics.push({
        id: `epic-${repFile.name.replace(/\.md$/, "")}`,
        number: "IMP",
        slug: `epic-${repFile.name.replace(/\.md$/, "")}`,
        initiativeId: initiatives[0]?.id || "workspace",
        title: reportTitle,
        declaredStatus: "done",
        smartStatus: "done",
        covers: [],
        hasRetrospective: false,
        relPath: repFile.relPath,
        declaredProgressPct: 100,
        smartProgressPct: 100,
        stories: [repStory]
      });
    } else {
      const failTitle = failingSuiteName
        ? `Resolve ${failedTestsCount} failing test(s) in ${failingSuiteName} (${passedTestsCount}/${totalTestsCount} passing)`
        : `Resolve ${failedTestsCount} failing test(s) reported in ${repFile.name}`;
      const failReason = `Smart AI scan of ${repFile.name} detected ${failedTestsCount} test failure(s)${failingSuiteName ? ` in ${failingSuiteName}` : ""}.`;
      const repStory = {
        id: `IMP.1`,
        key: `${repFile.name}-delivery`,
        overrideKey: `${repFile.name}#1`,
        epicSlug: `epic-${repFile.name.replace(/\.md$/, "")}`,
        epicTitle: reportTitle,
        title: failTitle,
        description: `Implementation report ${repFile.name} recorded ${failedTestsCount} test failure(s) (${passedTestsCount}/${totalTestsCount} passing).`,
        verify: "Full test suite passes at 100%.",
        covers: [],
        declaredStatus: "in-progress",
        smartStatus: "review",
        aiReconciled: true,
        smartEvidence: failReason,
        smartReason: failReason,
        planPath: repFile.relPath,
        recommendedModel: recommendModelForBmadSkill("/bmad-build", availableModels)
      };
      allStories.push(repStory);
      epics.push({
        id: `epic-${repFile.name.replace(/\.md$/, "")}`,
        number: "IMP",
        slug: `epic-${repFile.name.replace(/\.md$/, "")}`,
        initiativeId: initiatives[0]?.id || "workspace",
        title: reportTitle,
        declaredStatus: "in-progress",
        smartStatus: "review",
        covers: [],
        hasRetrospective: false,
        relPath: repFile.relPath,
        declaredProgressPct: 0,
        smartProgressPct: 0,
        stories: [repStory]
      });

      smartInsights.push({
        type: "test-health",
        severity: "warning",
        title: `${failedTestsCount} Test Failure(s) Noted in ${repFile.name}${failingSuiteName ? ` (${failingSuiteName})` : ""}`,
        detail: `${repFile.relPath} reports ${passedTestsCount}/${totalTestsCount} tests passing and ${failedTestsCount} failure(s)${failingSuiteName ? ` in ${failingSuiteName}` : ""}.`
      });

      failingReports.push({
        name: repFile.name,
        relPath: repFile.relPath,
        failedTestsCount,
        passedTestsCount,
        totalTestsCount,
        failingSuiteName
      });
    }
  }

  // Resolve cross-epic and intra-epic dependencies (`after` / `blocks` / `waitingOn` / `isBlocked`)
  resolveDependencyGraph(epics, allStories);

  // Categorize key artifacts across the 4 BMAD phases & build master last-modified artifact list
  const phaseArtifacts = {
    "1-analysis": [],
    "2-planning": [],
    "3-solutioning": [],
    "4-implementation": []
  };

  const modifiedPathsSet = new Set((git.modifiedFiles || []).map((m) => m.path.replace(/\\/g, "/")));
  const untrackedPathsSet = new Set((git.untrackedFiles || []).map((u) => u.replace(/\\/g, "/")));

  function fileGitStatus(relPath) {
    const norm = relPath.replace(/\\/g, "/");
    if (modifiedPathsSet.has(norm)) return "modified";
    for (const u of untrackedPathsSet) {
      if (norm === u || norm.startsWith(u.replace(/\/$/, "") + "/")) return "untracked";
    }
    return "committed";
  }

  const rootContextCandidates = [];
  for (const rootDoc of ["AGENTS.md", "CONTEXT.md"]) {
    const full = join(workspaceRoot, rootDoc);
    if (existsSync(full)) {
      try {
        const lst = lstatSync(full);
        if (!lst.isFile() || lst.isSymbolicLink()) continue;
        rootContextCandidates.push({
          name: rootDoc,
          relPath: rootDoc,
          fullPath: full,
          size: lst.size,
          mtimeMs: lst.mtimeMs
        });
      } catch {}
    }
  }

  const combinedArtifactFiles = [...rootContextCandidates, ...allDiscoveredFiles];
  const uniqueArtifactFiles = [];
  const seenRelPaths = new Set();
  for (const f of combinedArtifactFiles) {
    if (seenRelPaths.has(f.relPath)) continue;
    seenRelPaths.add(f.relPath);
    uniqueArtifactFiles.push(f);
  }

  // Disambiguate files sharing the same basename by finding the shortest unique
  // trailing path suffix (so e.g. epic-a/tickets/tickets.toml and
  // epic-b/tickets/tickets.toml never collide as identical "tickets/tickets.toml").
  const filesByName = new Map();
  for (const f of uniqueArtifactFiles) {
    if (!filesByName.has(f.name)) filesByName.set(f.name, []);
    filesByName.get(f.name).push(f);
  }
  const displayLabelByRelPath = new Map();
  for (const [name, group] of filesByName.entries()) {
    if (group.length === 1) {
      displayLabelByRelPath.set(group[0].relPath, name);
      continue;
    }
    const splitParts = group.map((f) => f.relPath.split("/"));
    for (let i = 0; i < group.length; i++) {
      const parts = splitParts[i];
      let depth = Math.min(2, parts.length);
      while (depth < parts.length) {
        const candidate = parts.slice(-depth).join("/");
        const collides = splitParts.some(
          (otherParts, j) => j !== i && otherParts.slice(-depth).join("/") === candidate
        );
        if (!collides) break;
        depth++;
      }
      displayLabelByRelPath.set(group[i].relPath, parts.slice(-depth).join("/"));
    }
  }

  const phaseShortNameById = Object.fromEntries(BMAD_PHASES.map((p) => [p.id, p.shortName]));
  const allArtifactsSorted = [];

  for (const f of uniqueArtifactFiles) {

    const lower = f.relPath.toLowerCase();
    let phaseId = null;
    let kind = "Artifact";

    if (f.name === "AGENTS.md") {
      phaseId = "1-analysis";
      kind = "Project Context";
    } else if (f.name === "CONTEXT.md") {
      phaseId = "1-analysis";
      kind = "Domain Context";
    } else if (lower.includes("product-brief") || lower.includes("brainstorm") || lower.includes("prfaq") || lower.includes("recon")) {
      phaseId = "1-analysis";
      kind = "Product Brief / Discovery";
    } else if (
      lower.includes("/prd") ||
      lower.includes("initiative-") ||
      lower.includes("design.md") ||
      lower.includes("experience.md") ||
      lower.includes("ux-") ||
      lower.includes("spec") ||
      lower.includes("plan-refonte")
    ) {
      phaseId = "2-planning";
      kind = lower.includes("ux") || lower.includes("design") || lower.includes("experience") ? "UX Design" : "PRD / Specification";
    } else if (
      lower.includes("architecture") ||
      lower.includes("tickets.toml") ||
      lower.includes("epics.md") ||
      lower.includes("epic-") ||
      lower.includes("sprint-status")
    ) {
      phaseId = "3-solutioning";
      kind = lower.includes("arch") ? "Architecture" : "Epics & Sprint Plan";
    } else if (
      lower.includes("rapport-") ||
      lower.includes("report-") ||
      lower.includes("journal-defauts") ||
      lower.includes("retrospective") ||
      lower.includes("deferred-work") ||
      lower.includes("plan-") ||
      lower.includes("story-")
    ) {
      phaseId = "4-implementation";
      kind = lower.includes("retro") ? "Retrospective" : lower.includes("story-") || lower.includes("plan-") ? "Story Plan" : "Implementation / QA";
    }

    if (!phaseId) continue;

    const displayLabel = displayLabelByRelPath.get(f.relPath) || f.name;

    const artItem = {
      name: f.name,
      displayLabel,
      relPath: f.relPath,
      kind,
      phaseId,
      phaseName: phaseShortNameById[phaseId] || phaseId,
      size: f.size || 0,
      mtimeMs: f.mtimeMs || 0,
      lastModifiedIso: f.mtimeMs ? new Date(f.mtimeMs).toISOString() : null,
      gitStatus: fileGitStatus(f.relPath)
    };

    phaseArtifacts[phaseId].push(artItem);
    allArtifactsSorted.push(artItem);
  }

  for (const pid of Object.keys(phaseArtifacts)) {
    phaseArtifacts[pid].sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
  }
  allArtifactsSorted.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));

  const totalStories = allStories.length;
  const declaredDoneStories = allStories.filter((s) => s.declaredStatus === "done").length;
  const smartDoneStories = allStories.filter((s) => s.smartStatus === "done").length;
  const builtStories = allStories.filter((s) => s.smartStatus === "built").length;
  const blockedStories = allStories.filter((s) => s.isBlocked || s.smartStatus === "blocked").length;
  const unrefinedEpics = epics.filter((e) => e.refined === false).length;
  const hitlStories = allStories.filter((s) => s.hitl === true).length;
  const openReviewFindingsCount = allStories.reduce((sum, s) => sum + (s.reviewFindings?.openCount || 0), 0);
  const reviewStories = allStories.filter((s) => s.smartStatus === "review").length;
  const inProgressStories = allStories.filter((s) => s.smartStatus === "in-progress").length;
  const backlogStories = allStories.filter((s) => s.smartStatus === "backlog" || s.smartStatus === "ready").length;
  const reconciledStoriesCount = allStories.filter((s) => s.aiReconciled).length;

  const declaredOverallPct = totalStories > 0 ? Math.round((declaredDoneStories / totalStories) * 100) : 0;
  const smartOverallPct = totalStories > 0 ? Math.round((smartDoneStories / totalStories) * 100) : 0;

  const hasPrd = phaseArtifacts["2-planning"].some((a) => a.kind.includes("PRD"));
  const hasUx = phaseArtifacts["2-planning"].some((a) => a.kind.includes("UX"));
  const hasArch = phaseArtifacts["3-solutioning"].some((a) => a.kind.includes("Architecture"));

  const phases = BMAD_PHASES.map((p) => {
    const arts = phaseArtifacts[p.id] || [];
    let progressPct = 0;
    let status = "pending";
    let summary = "";

    if (p.id === "1-analysis") {
      progressPct = arts.length >= 2 ? 100 : arts.length === 1 ? 60 : 15;
      status = progressPct === 100 ? "done" : "in-progress";
      summary =
        arts.length > 0
          ? `${arts.length} discovery & context artifact(s) active (${arts.slice(0, 3).map((a) => a.name).join(", ")}).`
          : "No Product Brief or AGENTS.md found yet — start Phase 1 with /bmad-project-context or /bmad-product-brief.";
    } else if (p.id === "2-planning") {
      progressPct = hasPrd && hasUx ? 100 : hasPrd || hasUx ? 70 : 10;
      status = progressPct === 100 ? "done" : progressPct >= 50 ? "in-progress" : "pending";
      summary =
        hasPrd && hasUx
          ? "PRD and UX Design artifacts (DESIGN.md / EXPERIENCE.md) verified."
          : hasPrd
            ? "PRD present; UX design specification (/bmad-ux) recommended."
            : "No PRD or Spec detected yet — run /bmad-prd or /bmad-spec.";
    } else if (p.id === "3-solutioning") {
      const hasEpics = epics.length > 0;
      progressPct = hasArch && hasEpics ? 100 : hasArch || hasEpics ? 65 : 10;
      status = progressPct === 100 ? "done" : progressPct >= 50 ? "in-progress" : "pending";
      summary =
        epics.length > 0
          ? `${epics.length} epics and ${totalStories} stories structured across workspace trackers.`
          : "No epics or sprint tracker found yet — run /bmad-architecture and /bmad-create-epics-and-stories.";
    } else if (p.id === "4-implementation") {
      progressPct = totalStories > 0 ? smartOverallPct : 0;
      status =
        totalStories === 0
          ? "pending"
          : smartOverallPct >= 95 && reviewStories === 0 && builtStories === 0 && blockedStories === 0
            ? "done"
            : "in-progress";
      summary =
        totalStories > 0
          ? `${smartDoneStories}/${totalStories} stories verified (${reconciledStoriesCount} AI-reconciled from plans, reports & retrospectives).`
          : "Awaiting epic/story breakdown before starting Phase 4 implementation.";
    }

    if (isV7) {
      summary = sanitizeV7Text(moduleCatalog, summary);
    }

    return {
      ...p,
      ...(isV7
        ? {
            keySkills: [
              ...new Set(p.keySkills.map((k) => mapToInstalledSkill(moduleCatalog, k)).filter(Boolean))
            ]
          }
        : {}),
      progressPct,
      status,
      summary,
      artifacts: arts.slice(0, 20),
      totalArtifactsCount: arts.length
    };
  });

  const unrefinedSlugSet = new Set(epics.filter((e) => e.refined === false).map((e) => e.slug));
  const pendingOrReviewStory =
    allStories.find((s) => !s.isBlocked && (s.smartStatus === "review" || s.smartStatus === "in-progress")) ||
    allStories.find((s) => !s.isBlocked && s.smartStatus !== "done" && s.smartStatus !== "built" && s.smartStatus !== "dropped" && !unrefinedSlugSet.has(s.epicSlug)) ||
    allStories.find((s) => s.smartStatus === "built") ||
    allStories.find((s) => s.smartStatus !== "done" && s.smartStatus !== "dropped") ||
    allStories[allStories.length - 1];

  const epicMissingRetro = epics.find((e) => e.smartStatus === "done" && !e.hasRetrospective);
  const uxArtifactNames = phaseArtifacts["2-planning"]
    .filter((a) => a.kind.includes("UX"))
    .map((a) => a.name)
    .slice(0, 3);

  const templateContext = {
    projectName,
    techStack,
    totalStories,
    completedStories: smartDoneStories,
    hasPrd,
    hasUx,
    hasArch,
    activeFocus:
      git.modifiedFiles.length > 0
        ? `recent changes in ${git.modifiedFiles.slice(0, 3).map((m) => basename(m.path)).join(", ")}`
        : pendingOrReviewStory
          ? `${pendingOrReviewStory.id} (${pendingOrReviewStory.title})`
          : git.recentCommits[0]?.subject
            ? git.recentCommits[0].subject
            : `${projectName} (${techStack})`,
    uxFocus:
      uxArtifactNames.length > 0
        ? `application views, user flows, and visual consistency with ${uxArtifactNames.join(" & ")}`
        : `core user workflows, visual hierarchy, and accessibility for ${projectName} (${techStack})`,
    nextStoryTitle: pendingOrReviewStory ? `${pendingOrReviewStory.id} (${pendingOrReviewStory.title})` : "next priority feature",
    nextStoryPrompt: pendingOrReviewStory
      ? `Complete and verify story ${pendingOrReviewStory.id} (${pendingOrReviewStory.title}): ${pendingOrReviewStory.verify || pendingOrReviewStory.description || "satisfy all acceptance criteria and unit tests"}`
      : `Implement the next priority story or feature in ${projectName} with automated unit and integration tests`,
    retroPrompt: epicMissingRetro
      ? `Run an evidence-backed retrospective for ${epicMissingRetro.title} (${epicMissingRetro.slug}) and record lessons learned`
      : `Run a retrospective on recent completed epics in ${projectName} and synthesize action items`
  };

  if (reconciledStoriesCount > 0) {
    smartInsights.unshift({
      type: "reconciliation",
      severity: "info",
      title: `Smart AI Progress Reconciliation (+${Math.max(0, smartDoneStories - declaredDoneStories)} stories verified)`,
      detail: `Static tracker reported ${declaredDoneStories}/${totalStories} stories done (${declaredOverallPct}%), while cross-checking story plans, retrospectives, and implementation reports confirms ${smartDoneStories}/${totalStories} stories (${smartOverallPct}%) delivered.`
    });
  }
  if (git.deletedBmadConfigFiles > 0) {
    smartInsights.push({
      type: "workspace-hygiene",
      severity: "warning",
      title: `${git.deletedBmadConfigFiles} Deleted _bmad/ Files in Working Tree`,
      detail: "git status shows uncommitted deletions under _bmad/. Restore them with git checkout -- _bmad or commit the migration cleanup intentionally."
    });
  }
  for (const df of defectLedgerFiles) {
    const dfText = safeReadText(df.fullPath, SCAN_LIMITS.heuristicReadBytes);
    const matches = dfText.match(/^##\s+(?:Défaut|Defect|Bug)\s+\d+/gim) || [];
    if (matches.length > 0) {
      smartInsights.push({
        type: "defect-ledger",
        severity: "success",
        title: `${matches.length} Defect Entries Tracked in ${df.name}`,
        detail: `${df.relPath} documents ${matches.length} triaged defect entries and their verification status.`
      });
    }
  }
  if (totalStories === 0 && outputFiles.length === 0) {
    smartInsights.push({
      type: "onboarding",
      severity: "info",
      title: `BMAD Onboarding Ready for ${projectName} (${techStack})`,
      detail: "No _bmad-output artifacts detected yet in this workspace. Use the recommended Phase 1 & Phase 2 prompts above to initialize project context, Product Brief, PRD, and UX specs."
    });
  }

  if (isV7 && moduleCatalog.installedSkills.length === 0) {
    smartInsights.push({
      type: "install-hint",
      severity: "warning",
      title: "No BMAD skills installed",
      detail: "A BMAD v7 workspace was detected but no installed skill was found under .zcode/skills or .agents/skills. Install the BMAD method module, then rescan."
    });
  }

  const diagnostics = v7Config
    ? detectWorkspaceDiagnostics(rootsInfo, { catalog: moduleCatalog, resolved: v7Config, homeDir })
    : { workspaceMode: "v6-legacy", staleScripts: [], unansweredQuestions: [], v6Leftovers: [], migrationCandidate: false };
  const draftDocs = v7Config
    ? detectDraftDocs(
        activeInitiative
          ? outputFiles.filter((f) => {
              const relOut = relative(bmadOutputDir, f.fullPath).replace(/\\/g, "/");
              return relOut === activeInitiative || relOut.startsWith(`${activeInitiative}/`);
            })
          : outputFiles
      )
    : [];
  if (diagnostics.staleScripts.length || diagnostics.unansweredQuestions.length) {
    smartInsights.push({
      type: "setup-notice",
      severity: "warning",
      title: "BMAD setup needs a refresh",
      detail: [
        diagnostics.staleScripts.length ? `Out-of-date _bmad/scripts: ${diagnostics.staleScripts.join(", ")}.` : "",
        diagnostics.unansweredQuestions.length ? `Unanswered setup questions: ${diagnostics.unansweredQuestions.map((q) => `${q.module}.${q.key}`).join(", ")}.` : "",
        "Run the installed bmad setup skill to refresh."
      ].filter(Boolean).join(" ")
    });
  }
  if (builtStories > 0) {
    smartInsights.push({
      type: "built-signoff",
      severity: "info",
      title: `${builtStories} Built Story(ies) Awaiting Sign-Off`,
      detail: `${builtStories} built story(ies) have completed implementation and await human walkthrough or code review before counting as done.`
    });
  }
  if (unrefinedEpics > 0) {
    smartInsights.push({
      type: "epic-gate",
      severity: "warning",
      title: `${unrefinedEpics} Unrefined Epic(s) Need Inception`,
      detail: `${unrefinedEpics} epic(s) have refined: false and must pass Epic Inception before coding.`
    });
  }
  if (blockedStories > 0) {
    smartInsights.push({
      type: "blockers",
      severity: "warning",
      title: `${blockedStories} Blocked Story(ies) Waiting on Dependencies`,
      detail: `${blockedStories} story(ies) are blocked by after dependencies, epic gates, or explicit blockers.`
    });
  }
  if (diagnostics.migrationCandidate) {
    smartInsights.push({
      type: "migration-notice",
      severity: "warning",
      title: "BMAD v6 leftovers found in a v7 workspace",
      detail: `Legacy v6 files remain (${diagnostics.v6Leftovers.join(", ")}). Run the installed bmad migration to clean them up.`
    });
  }

  const recommendations = buildRecommendations({
    draftDocs,
    catalog: moduleCatalog,
    projectName,
    techStack,
    persisted,
    epics,
    allStories,
    templateContext,
    hasPrd,
    hasUx,
    hasArch,
    availableModels,
    failingReports
  });

  const v7Skills = moduleCatalog.skills.map((s) => {
    const when = sanitizeV7Text(moduleCatalog, s.when);
    return {
      skill: s.skill,
      displayName: s.skill.replace(/^bmad-/, "").replace(/-/g, " "),
      code: s.skill,
      module: s.module,
      phase: s.phase,
      precededBy: [],
      followedBy: s.after.filter((n) => moduleCatalog.installedSkills.includes(n)),
      description: when,
      contextualCommand: `/${s.skill} "Use for ${projectName}: ${when || s.skill}"`,
      recommendedModel: recommendModelForBmadSkill(s.skill, availableModels)
    };
  });
  const skillsWithPrompts = isV7 ? v7Skills : BMAD_SKILLS_CATALOG.map((s) => ({
    skill: s.skill,
    displayName: s.displayName,
    code: s.code,
    module: s.module,
    phase: s.phase,
    precededBy: s.precededBy,
    followedBy: s.followedBy,
    description: s.description,
    contextualCommand: s.promptTemplate(templateContext),
    recommendedModel: recommendModelForBmadSkill(s.skill, availableModels, s.modelProfile)
  }));

  const agentsWithModels = (isV7
    ? BMAD_AGENTS_CATALOG.filter((a) => moduleCatalog.installedSkills.includes(a.skill))
    : BMAD_AGENTS_CATALOG
  ).map((a) => ({
    ...a,
    recommendedModel: recommendModelForBmadSkill(a.skill, availableModels, a.modelProfile)
  }));

  const taskQueue = buildTaskQueueView(persisted.taskQueue, allStories, availableModels);
  const activeAdvisorOverride = isAdvisorOverrideStale(persisted) ? null : persisted.agentAdvisorOverride;

  return {
    scannedAt: new Date().toISOString(),
    workspaceRoot,
    projectName,
    techStack,
    availableModels,
    providerState,
    git,
    taskQueue,
    metrics: {
      totalEpics: epics.length,
      completedEpics: epics.filter((e) => e.smartStatus === "done").length,
      totalStories,
      declaredDoneStories,
      smartDoneStories,
      builtStories,
      blockedStories,
      unrefinedEpics,
      hitlStories,
      openReviewFindingsCount,
      reviewStories,
      inProgressStories,
      backlogStories,
      reconciledStoriesCount,
      declaredOverallPct,
      smartOverallPct
    },
    turnAnalysis: {
      turnCount: persisted.turnCount || 0,
      lastUserPrompt: persisted.lastUserPrompt || "",
      lastUserPromptAt: persisted.lastUserPromptAt || null,
      lastAssistantSummary: summarizeAssistantTurn(persisted.lastAssistantMessage, persisted.lastUserPrompt, activeAdvisorOverride),
      lastTurnAnalyzedAt: persisted.lastTurnAnalyzedAt || null,
      recentTouchedFiles: persisted.recentTouchedFiles || [],
      lastLaunchedSession: persisted.lastLaunchedSession || null,
      aiSummaryHeadline: (() => {
        const headline =
          activeAdvisorOverride?.headline ||
          buildTurnHeadline(persisted.lastUserPrompt, persisted.lastAssistantMessage, projectName, smartOverallPct, totalStories);
        return isV7 ? sanitizeV7Text(moduleCatalog, headline) : headline;
      })(),
      currentFocus: buildCurrentFocus(persisted, activeAdvisorOverride)
    },
    recommendations,
    smartInsights,
    phases,
    artifacts: allArtifactsSorted,
    initiatives,
    epics,
    skillsCatalog: skillsWithPrompts,
    agentsCatalog: agentsWithModels,
    moduleCatalog,
    v7Context: {
      workspaceMode: diagnostics.workspaceMode,
      effectiveRoot: rootsInfo.effectiveRoot,
      bmadRoots: rootsInfo.bmadRoots,
      workspaceLink: rootsInfo.workspaceLink,
      configUserReadOnly: rootsInfo.configUserReadOnly,
      activeInitiative,
      requestedInitiative: v7Config?.requestedInitiative || "",
      availableInitiatives: v7Config?.availableInitiatives || [],
      outputFolder: v7Config?.outputFolder || "",
      standalone: v7Config?.standalone || false,
      testArtifacts: v7Config?.testArtifacts || "",
      rulesCount: v7Config?.rulesCount || 0,
      userConfigFallback: v7Config?.userConfigFallback || false,
      configProblems: v7Config?.problems || [],
      draftDocs,
      staleScripts: diagnostics.staleScripts,
      unansweredQuestions: diagnostics.unansweredQuestions,
      v6Leftovers: diagnostics.v6Leftovers,
      migrationCandidate: diagnostics.migrationCandidate,
      uvAvailable: probeUvAvailabilitySyncHint(),
      scanDurationMs: Math.round((performance.now() - scanStart) * 100) / 100
    }
  };
}

/**
 * Assemble the SessionStart hook `additionalContext` block from a scan result
 * (R19): activation banner, smart-vs-static metrics, active provider counts,
 * top-3 `/bmad-<skill> "<prompt>"` recommendations with providerId/modelId,
 * and the companion guidance rules. Single source of truth — the hook only
 * scans, emits, and never assembles presentation strings itself.
 */
export function buildSessionStartContext(scan) {
  const topRecs = scan.recommendations
    .slice(0, 3)
    .map((r) => `- \`${r.fullCommand}\` [Recommended Model: \`${r.recommendedModel?.modelId}\` — ${r.recommendedModel?.tier}] (${r.title})`)
    .join("\n");

  const isV7 = Boolean(scan?.moduleCatalog?.isV7);
  const exampleCmd = isV7
    ? resolveInstalledCommand(scan.moduleCatalog, "bmad-code-review", "bmad-build", "bmad", ...(scan.moduleCatalog.installedSkills || []))
    : "/bmad-code-review";
  const examplePrompt =
    exampleCmd === "/bmad-code-review"
      ? "Review the recent changes in ..."
      : "Complete and verify the next step in ...";
  const exampleGuidance = exampleCmd
    ? `(e.g., \`${exampleCmd} "${examplePrompt}"\`, never a bare \`${exampleCmd}\`)`
    : `(install BMAD skills first, then provide \`/<installed-skill> "<contextual prompt>"\` — never a bare skill name)`;

  return [
    `[BMAD Companion Active for ${scan.projectName} (${scan.techStack})]`,
    `Smart Progress: ${scan.metrics.smartDoneStories}/${scan.metrics.totalStories} stories complete (${scan.metrics.smartOverallPct}% smart vs ${scan.metrics.declaredOverallPct}% static tracker; ${scan.metrics.reconciledStoriesCount} stories AI-reconciled across ${scan.metrics.totalEpics} epics).`,
    `Active Providers & Models: ${scan.availableModels.length} enabled models across ${(scan.providerState?.activeProviders || []).map((p) => `${p.providerName} (${p.modelCount})`).join(", ") || "host defaults"}.`,
    `Recommended Next BMAD Prompts & Models:\n${topRecs}`,
    `Companion Guidance:`,
    `1. Whenever advising the user on BMAD-METHOD or after completing a meaningful task, always provide concrete contextual prompts ${exampleGuidance} along with a dynamically chosen model from \`ListModels\` (respecting active provider state & subscription), and call \`bmad_update_advisor\` (passing \`hostModels\` when \`ListModels\` is inspected) or \`bmad_open_companion\` when updating the right-side BMAD Companion panel.`
  ].join("\n");
}

function normalizeComparablePrompt(text) {
  let str = String(text || "").trim();
  const hasQuote = str.endsWith('"');
  if (hasQuote) str = str.slice(0, -1);
  str = str
    .replace(/^\/bmad-build-auto\b/i, "/bmad-build")
    .replace(EXECUTION_POLICY_RE, "")
    .replace(ROUTE_HINT_RE, "")
    .replace(PLAN_HALT_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  return (hasQuote ? `${str}"` : str).toLowerCase();
}

function parseIsoMs(value) {
  if (!value) return Number.NaN;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : Number.NaN;
}

function isAdvisorOverrideStale(persisted) {
  const override = persisted?.agentAdvisorOverride;
  if (!override || typeof override !== "object") return true;
  const overrideMs = parseIsoMs(override.updatedAt);
  if (!Number.isFinite(overrideMs)) return false;

  const wfCompletedMs = parseIsoMs(persisted.lastWorkflowCompletedAt);
  if (Number.isFinite(wfCompletedMs) && wfCompletedMs > overrideMs) {
    return true;
  }

  const q = persisted.taskQueue;
  if (q && typeof q === "object") {
    const queueUpdatedMs = parseIsoMs(q.updatedAt);
    if (q.status === "completed" && Number.isFinite(queueUpdatedMs) && queueUpdatedMs > overrideMs) {
      return true;
    }
  }

  // AD-18 same-turn-safe focus freshness: a focusSummary expires only when a
  // DIFFERENT conversation completes after it was written, or a newer prompt
  // starts after it. A Stop firing seconds after bmad_update_advisor in the
  // same session must not kill the summary just written.
  if (typeof override.focusSummary === "string" && override.focusSummary.trim()) {
    const focusSessionId = String(override.focusSummarySessionId || "");
    // An unbound focusSummary (no sessionId) has no conversation to compare
    // against, so skip the completion-expiry loop entirely — otherwise its own
    // session's Stop would always look "different" and kill the fresh summary.
    if (focusSessionId) {
      const conversations = Array.isArray(persisted.recentConversations) ? persisted.recentConversations : [];
      for (const entry of conversations) {
        const completedMs = parseIsoMs(entry?.completedAt);
        if (
          Number.isFinite(completedMs) &&
          completedMs > overrideMs &&
          String(entry?.sessionId || "") !== focusSessionId
        ) {
          return true;
        }
      }
    }
    const promptMs = parseIsoMs(persisted.lastUserPromptAt);
    if (Number.isFinite(promptMs) && promptMs > overrideMs) {
      return true;
    }
  }
  return false;
}

function isRecommendationCompleted(rec, persisted, allStories = []) {
  if (!rec || typeof rec !== "object") return false;

  const queueItems = Array.isArray(persisted?.taskQueue?.items) ? persisted.taskQueue.items : [];
  for (const item of queueItems) {
    if (item?.status !== "done") continue;
    if (recommendationMatchesCompletedItem(rec, item)) {
      return true;
    }
  }

  const skill = String(rec.skill || "").trim().toLowerCase();
  if (skill === "/bmad-build" || skill === "/bmad-build-auto" || skill === "bmad-build" || skill === "bmad-build-auto") {
    const haystack = `${rec.title || ""} ${rec.fullCommand || ""}`;
    const storyMatch = /\b(?:story|ticket)\s+(\d+\.\d+)\b/i.exec(haystack);
    if (storyMatch) {
      const matched = allStories.find((s) => String(s.id) === storyMatch[1]);
      if (matched && matched.smartStatus === "done") {
        return true;
      }
    }
  }

  return false;
}

function summarizeAssistantTurn(lastAssistantMessage, lastUserPrompt, override) {
  if (override?.turnSummary) return override.turnSummary;
  if (!lastAssistantMessage && !lastUserPrompt) {
    return "Ready to analyze your next prompt result. Launching any prompt below automatically opens a new session with its recommended AI model.";
  }
  const clean = String(lastAssistantMessage || "")
    .replace(/```[\s\S]*?```/g, "[code block]")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) {
    return `Prompt active: "${String(lastUserPrompt).slice(0, 140)}". Awaiting turn completion for post-prompt analysis.`;
  }
  return clean.length > 260 ? `${clean.slice(0, 257)}...` : clean;
}

function buildTurnHeadline(lastUserPrompt, lastAssistantMessage, projectName, smartOverallPct, totalStories) {
  const combined = `${lastUserPrompt || ""} ${lastAssistantMessage || ""}`.toLowerCase();
  if (!combined.trim()) {
    if (totalStories === 0) {
      return `${projectName} has no BMAD tracker artifacts yet — ready to launch Phase 1 in a new session with a recommended model.`;
    }
    return `${projectName} is at ${smartOverallPct}% Smart BMAD completion — click Launch on any card below to start a new session with its recommended model.`;
  }
  if (/ux|ui|xaml|css|html|design|theme|layout|component|contrast/i.test(combined)) {
    return "Last turn focused on UI/UX — recommended next step is a UX specification update (/bmad-ux) or multi-lens code review (/bmad-code-review).";
  }
  if (/bug|erreur|error|fix|defaut|defect|test|fail/i.test(combined)) {
    return "Last turn addressed defects or tests — recommended next step is automated QA verification (/bmad-qa-generate-e2e-tests) or code review (/bmad-code-review).";
  }
  if (/epic|story|sprint|ticket|plan|backlog|prd|arch/i.test(combined)) {
    return "Last turn touched planning or sprint tracking — recommended next step is sprint status reconciliation (/bmad-sprint-planning) or story execution (/bmad-build).";
  }
  return `Analyzed latest prompt result for ${projectName} (${totalStories > 0 ? `${smartOverallPct}% stories complete` : "onboarding mode"}) — launch the next step in a new session below.`;
}

// ---------------------------------------------------------------------------
// Plain-language Work copy (AD-8 / AD-18 / RD-9).
// One shared jargon filter guards every Work-facing string: currentFocus.text,
// plainTitle, and plainSummary must never carry /bmad-* commands, BMAD tokens,
// phase codes, tracker filenames, or epic-slug#num override keys.
// ---------------------------------------------------------------------------

export const BMAD_JARGON_PATTERN = String.raw`\/bmad-[a-z0-9-]+(?![\/\w-]|\.\w)|\$bmad(?:-[a-z0-9-]+)?\b|(?<![\w\-./\\])(?!bmad-companion\b)bmad(?:-[a-z0-9-]+)?\b|(?<![\w\-./\\])[1-4]-(?:analysis|planning|solutioning|implementation)\b|\bsprint-status\.ya?ml\b|\btickets\.toml\b|\bskills-lock\.json\b|\b[a-z0-9-]+#[a-z0-9.]+\b`;
const BMAD_JARGON_STRIP_RE = new RegExp(BMAD_JARGON_PATTERN, "gi");
const BMAD_JARGON_TEST_RE = new RegExp(BMAD_JARGON_PATTERN, "i");

export function containsBmadJargon(text) {
  return BMAD_JARGON_TEST_RE.test(String(text || ""));
}

export function stripMarkdown(text) {
  return String(text || "")
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)\s\n]*(?=\s|$)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)\s\n]*(?=\s|$)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/`+/g, "")
    .replace(/\\([`*_{}\[\]()#~|])/g, "$1")
    .replace(/^\s*[-*_]{3,}\s*$/gm, " ")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/gm, " ")
    .replace(/\|\s*(?::?-{3,}:?\s*\|)+/g, " ")
    .replace(/(?:^|\s)\|\s*(?=\S)/g, " ")
    .replace(/\s*\|(?=\s|$)/g, " ")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/(^|\s)#{1,6}\s+(?=\S)/g, "$1")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(^|\s)>\s+(?=\*\*|__|#{1,6}\s)/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/(^|\s)-\s+(?=(?:\*\*|__|[A-Z][^:\n]{1,40}:|\[[ xX]\]\s))/g, "$1")
    .replace(/(^|\s)[*+]\s+(?=(?:\*\*|__|[A-Za-z"'`(\[]))/g, "$1")
    .replace(/(^|\s)\[[ xX]\]\s+/g, "$1")
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
    .replace(/__([^_\n]+?)__/g, "$1")
    .replace(/~~([^~\n]+?)~~/g, "$1")
    .replace(/~~/g, "")
    .replace(/(^|[\s(\["'\-])\*([^*\n\s](?:[^*\n]*?[^*\n\s])?)\*(?=[\s.,;:!?)\]"'—–…]|$)/g, "$1$2")
    .replace(/(^|[\s(\["'\-])_([^_\n\s](?:[^_\n]*?[^_\n\s])?)_(?=[\s.,;:!?)\]"'—–…]|$)/g, "$1$2")
    .replace(/(^|[\s(\["'])\*(?=[A-Za-z"'(][^*\n]*$)/g, "$1")
    .replace(/\*{2,}|_{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripBmadJargon(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(BMAD_JARGON_STRIP_RE, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// Collapse a raw snippet into one plain sentence bounded to maxChars, cutting
// at a word boundary so the hero never shows a mid-word truncation.
function plainSentenceFrom(text, maxChars) {
  const clean = stripBmadJargon(stripMarkdown(text));
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "")}…`;
}

function ensureSentenceEnding(text) {
  const clean = String(text || "").trim();
  if (!clean) return "";
  return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
}

// Recommendation plain copy only (AD-8): keep whole grammatical sentences.
// Drop any sentence containing a jargon token and any parenthetical containing
// an artifact filename (.md/.toml/.yaml/.yml/.json), instead of stripping
// tokens mid-sentence and leaving ungrammatical fragments. Current-focus
// snippet stripping (plainSentenceFrom) is intentionally left unchanged.
const ARTIFACT_FILENAME_PAREN_RE = /\([^)]*\.(?:md|toml|ya?ml|json)\b[^)]*\)/gi;

function plainSentencesFrom(text, maxChars) {
  const clean = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(ARTIFACT_FILENAME_PAREN_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const kept = [];
  for (const sentence of clean.split(/(?<=[.!?…])\s+/)) {
    const trimmed = sentence.trim();
    if (!trimmed || containsBmadJargon(trimmed)) continue;
    const candidate = kept.length > 0 ? `${kept.join(" ")} ${trimmed}` : trimmed;
    if (candidate.length > maxChars) {
      if (kept.length === 0) {
        // Bound an overlong first sentence at a word boundary.
        const cut = trimmed.slice(0, maxChars);
        const lastSpace = cut.lastIndexOf(" ");
        return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "")}…`;
      }
      break;
    }
    kept.push(trimmed);
  }
  return kept.join(" ");
}

// Plain-language recommendation copy (AD-8): derived from the existing
// title/rationale as whole jargon-free sentences; original fields stay untouched.
function buildPlainRecCopy(rec) {
  const isCodeReview = /^\/?bmad-(?:code-review|review)\b/i.test(String(rec?.skill || "").trim());
  const cleanTitleFallback = plainSentenceFrom(String(rec?.title || "").replace(ARTIFACT_FILENAME_PAREN_RE, " "), 90);
  const cleanRationaleFallback = plainSentenceFrom(String(rec?.rationale || "").replace(ARTIFACT_FILENAME_PAREN_RE, " "), 200);
  const plainTitle =
    plainSentencesFrom(rec.title, 90) ||
    cleanTitleFallback ||
    plainSentencesFrom(rec.rationale, 90) ||
    (isCodeReview ? "Review recent code changes" : "Suggested next step for your project");
  const plainSummary =
    plainSentencesFrom(rec.rationale, 200) ||
    plainSentencesFrom(rec.title, 200) ||
    cleanRationaleFallback ||
    cleanTitleFallback ||
    (isCodeReview
      ? "Check recent code and document changes for edge cases, regressions, and missing tests."
      : "A concrete next step tailored to your workspace.");
  return { plainTitle, plainSummary };
}

// Clean focus text without premature mid-sentence or 2-sentence truncation:
// strip Markdown & jargon per paragraph, preserve paragraph breaks, and only
// fall back to word-boundary bounding if content exceeds maxChars.
function cleanFocusText(text, maxChars = 1200) {
  const rawParagraphs = String(text || "")
    .split(/\r?\n+/)
    .map((p) =>
      stripBmadJargon(stripMarkdown(p))
        // Drop dangling empty sub-heading stubs like ": What it replaces (v0.4.0):" left at a snippet cap
        .replace(/:\s+(?:(?!\.\s)[^\n:]){1,60}:\s*$/, ".")
        .replace(/:\s*$/, ".")
        .trim()
    )
    .filter(Boolean);
  const clean = rawParagraphs.join("\n\n");
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "")}…`;
}

function formatPromptForFocus(rawPrompt) {
  const raw = String(rawPrompt || "").trim();
  if (!raw) return "";
  const queueTaskMatch = raw.match(
    /^\s*Execute\s+(?:BMAD\s+)?Queue\s+Task\s+#(\d+):\s*(.+?)(?:\s+Command\s*\/\s*Intent:[\s\S]*)?$/i
  );
  if (queueTaskMatch) {
    return `Queue task #${queueTaskMatch[1]}: ${queueTaskMatch[2].trim()}`;
  }
  const workflowWrapperMatch = raw.match(
    /^\s*Run custom command \/workflow\.[\s\S]*?for this request:\s*"([^"\n]+)/i
  );
  if (workflowWrapperMatch) {
    return workflowWrapperMatch[1].trim();
  }
  return raw;
}

function buildTurnFocusText(turn) {
  if (!turn || typeof turn !== "object") return "";
  const outcome = cleanFocusText(turn.outcomeSnippet, 1200);
  const prompt = cleanFocusText(formatPromptForFocus(turn.promptSnippet), 1200);
  if (!outcome && !prompt) return "";
  const parts = [];
  if (outcome) parts.push(ensureSentenceEnding(outcome));
  if (prompt) parts.push(`You asked: ${ensureSentenceEnding(prompt)}`);
  return parts.join(" ");
}

function buildTurnsSummaryText(turns) {
  const valid = (Array.isArray(turns) ? turns : [])
    .map((turn, idx) => ({ turnNumber: idx + 1, text: buildTurnFocusText(turn) }))
    .filter((entry) => Boolean(entry.text));
  if (valid.length === 0) return "";
  if (valid.length === 1) return valid[0].text;
  // Latest-first ordering: keep the newest turn at the top, followed by earlier turns chronologically newest-to-oldest.
  const reversed = [...valid].reverse();
  return reversed
    .map((entry, idx) => (idx === 0 ? `Latest: ${entry.text}` : `Turn ${entry.turnNumber}: ${entry.text}`))
    .join("\n\n");
}

function buildConversationFocusText(conv) {
  if (!conv || typeof conv !== "object") return "";
  if (Array.isArray(conv.turns) && conv.turns.length > 0) {
    const turnsText = buildTurnsSummaryText(conv.turns);
    if (turnsText) return turnsText;
  }
  return buildTurnFocusText(conv);
}

// Deterministic jargon-free current-focus synthesis (AD-18). Priority:
// 1. fresh advisor/stop focusSummary override (jargon-validated, full summary),
// 2. recorded conversation turns (latest first across the whole conversation),
// 3. sessionless accumulated turns / last prompt & assistant text,
// 4. plain ready-state sentence.
// Never reuses buildTurnHeadline strings or aiSummaryHeadline.
function buildCurrentFocus(persisted, activeAdvisorOverride) {
  const conversations = Array.isArray(persisted.recentConversations) ? persisted.recentConversations : [];
  const conversationCount = conversations.length;
  const base = { basisLabel: "Current focus", conversationCount };

  const convItems = [];
  for (const conv of conversations) {
    const convText = buildConversationFocusText(conv);
    if (!convText) continue;
    convItems.push({
      text: convText,
      source: "deterministic",
      ...(conv.sessionId ? { sessionId: conv.sessionId } : {}),
      ...(conv.updatedAt ? { updatedAt: conv.updatedAt } : {})
    });
  }

  const overrideFocus =
    activeAdvisorOverride && typeof activeAdvisorOverride.focusSummary === "string"
      ? activeAdvisorOverride.focusSummary.trim()
      : "";
  const overrideText = overrideFocus ? ensureSentenceEnding(cleanFocusText(overrideFocus, 4000)) : "";
  if (overrideText && !containsBmadJargon(overrideFocus)) {
    const source =
      activeAdvisorOverride.focusSummarySource === "stop-synthesis" ? "stop-synthesis" : "advisor-override";
    const text = overrideText;
    const overrideSessionId = String(activeAdvisorOverride.focusSummarySessionId || "").trim();
    const overrideItem = {
      text,
      source,
      ...(overrideSessionId ? { sessionId: overrideSessionId } : {}),
      ...(activeAdvisorOverride.updatedAt ? { updatedAt: activeAdvisorOverride.updatedAt } : {})
    };
    const remaining = overrideSessionId
      ? convItems.filter((item) => item.sessionId !== overrideSessionId)
      : convItems;
    const items = [overrideItem, ...remaining].slice(0, CONVERSATION_LIMITS.maxConversations);
    return { ...base, text, source, items };
  }

  if (convItems.length > 0) {
    const items = convItems.slice(0, CONVERSATION_LIMITS.maxConversations);
    return { ...base, text: items[0].text, source: "deterministic", items };
  }

  const sessionlessText = buildTurnsSummaryText(persisted.sessionlessTurns);
  if (sessionlessText) {
    return {
      ...base,
      text: sessionlessText,
      source: "deterministic",
      items: [
        {
          text: sessionlessText,
          source: "deterministic",
          ...(persisted.lastTurnAnalyzedAt ? { updatedAt: persisted.lastTurnAnalyzedAt } : {})
        }
      ]
    };
  }

  const lastPrompt = cleanFocusText(formatPromptForFocus(persisted.lastUserPrompt), 1200);
  const lastAssistant = cleanFocusText(persisted.lastAssistantMessage, 1200);
  if (lastPrompt || lastAssistant) {
    const parts = [];
    if (lastAssistant) parts.push(ensureSentenceEnding(lastAssistant));
    if (lastPrompt) parts.push(`You asked: ${ensureSentenceEnding(lastPrompt)}`);
    const text = parts.join(" ");
    return {
      ...base,
      text,
      source: "deterministic",
      items: [
        {
          text,
          source: "deterministic",
          ...(persisted.lastTurnAnalyzedAt ? { updatedAt: persisted.lastTurnAnalyzedAt } : {})
        }
      ]
    };
  }

  const readyText =
    "This workspace is ready for its next step. Pick a suggestion below to start a new conversation with a recommended model.";
  return {
    ...base,
    text: readyText,
    source: "deterministic",
    items: [{ text: readyText, source: "deterministic" }]
  };
}

function buildRecommendations({
  draftDocs = [],
  catalog,
  projectName,
  techStack,
  persisted,
  epics,
  allStories,
  templateContext,
  hasPrd,
  hasUx,
  hasArch,
  availableModels,
  failingReports = []
}) {
  const recs = [];
  const seenSkills = new Set();

  function addRec(rec, { supersededAfterMs = 0 } = {}) {
    if (catalog?.isV7) {
      const mapped = mapToInstalledSkill(catalog, rec.skill);
      if (!mapped) return;
      rec = {
        ...rec,
        skill: `/${mapped}`,
        fullCommand: sanitizeV7Text(catalog, rec.fullCommand),
        title: sanitizeV7Text(catalog, rec.title),
        rationale: sanitizeV7Text(catalog, rec.rationale)
      };
    }
    if (seenSkills.has(rec.skill + "::" + rec.fullCommand)) return;
    if (isRecommendationInLedger(rec, persisted?.completedRecommendations, Date.now(), supersededAfterMs)) return;
    seenSkills.add(rec.skill + "::" + rec.fullCommand);
    const defaultModel = recommendModelForBmadSkill(rec.skill, availableModels);
    const recommendedModel = rec.recommendedModel
      ? {
          modelId: rec.recommendedModel.modelId || defaultModel.modelId,
          shortName: (rec.recommendedModel.modelId || defaultModel.modelId).split("/").pop(),
          tier: rec.recommendedModel.tier || defaultModel.tier,
          reason: rec.recommendedModel.reason || defaultModel.reason
        }
      : defaultModel;
    recs.push({
      id: `rec-${recs.length + 1}`,
      ...rec,
      // AD-8 / RD-9: every recommendation carries jargon-free Work copy while
      // title/rationale/skill/phase stay untouched for the Action Window.
      ...buildPlainRecCopy(rec),
      recommendedModel
    });
  }

  // 1. Honor explicit AI Advisor override pushed via MCP tool bmad_update_advisor
  //    (skip if superseded by a completed workflow/queue, and filter out already-completed tasks/stories)
  const activeOverride = isAdvisorOverrideStale(persisted) ? null : persisted.agentAdvisorOverride;
  if (Array.isArray(activeOverride?.recommendations)) {
    const contextualCmdRe = /^\/bmad-[a-z0-9-]+\s+".+"$/;
    const providerModelRe = /^[^/\s]+\/.+$/;
    for (const r of activeOverride.recommendations) {
      if (r && r.skill && r.fullCommand) {
        if (isRecommendationCompleted(r, persisted, allStories)) {
          continue;
        }
        const cleanSkill = String(r.skill).trim().startsWith("/")
          ? String(r.skill).trim()
          : `/${String(r.skill).trim()}`;
        let fullCommand = String(r.fullCommand).trim();
        if (!fullCommand.startsWith("/") && fullCommand.startsWith("bmad-")) {
          fullCommand = `/${fullCommand}`;
        }
        if (!contextualCmdRe.test(fullCommand)) {
          const fallbackPrompt = String(
            r.title || r.rationale || `Continue ${cleanSkill} workflow for ${projectName}`
          )
            .replace(/"/g, "'")
            .trim();
          fullCommand = `${cleanSkill} "${fallbackPrompt}"`;
        }
        const validRecommendedModel =
          typeof r.recommendedModel === "string" && providerModelRe.test(r.recommendedModel.trim())
            ? r.recommendedModel.trim()
            : null;
        addRec({
          skill: cleanSkill,
          fullCommand,
          title: r.title || `AI Advisor: ${cleanSkill}`,
          rationale: r.rationale || "Synthesized by ZCode AI from the latest turn and workspace state.",
          phase: r.phase || "4-implementation",
          priority: r.priority || "high",
          badge: "AI Turn Synthesis",
          recommendedModel: validRecommendedModel
            ? {
                modelId: validRecommendedModel,
                reason: r.modelReason || `Selected by AI Advisor for ${cleanSkill}`
              }
            : undefined
        }, { supersededAfterMs: parseIsoMs(activeOverride.updatedAt) || 0 });
      }
    }
  }

  // 1b. Emit high-priority remediation recommendation on failCount > 0 (C12)
  for (const fr of failingReports) {
    const suiteLabel = fr.failingSuiteName ? ` in ${fr.failingSuiteName}` : "";
    addRec({
      skill: "/bmad-build",
      fullCommand: `/bmad-build "Remediate ${fr.failedTestsCount} failing test(s) reported in ${fr.name}${suiteLabel}: fix failing tests and restore passing baseline"`,
      title: `Remediate Test Failures: ${fr.failedTestsCount} failing test(s) in ${fr.name}`,
      rationale: `Smart AI scan detected ${fr.failedTestsCount} test failure(s) in ${fr.name}. BMAD quality gate requires 100% passing tests before completing stories or reconciling trackers.`,
      phase: "4-implementation",
      priority: "high",
      badge: "Remediation"
    });
  }

  // 2. If workspace has no BMAD stories/artifacts yet, prioritize Phase 1-3 onboarding prompts
  if (allStories.length === 0 && !hasPrd && !hasArch) {
    addRec({
      skill: "/bmad-project-context",
      fullCommand: `/bmad-project-context "Initialize or refresh AGENTS.md for ${projectName} (${techStack}) with verified build/test commands, coding conventions, and architectural boundaries"`,
      title: "Initialize Repository Agent Context (AGENTS.md)",
      rationale: "Establishing verified project instructions in AGENTS.md ensures all subsequent BMAD agents follow your repository's exact conventions.",
      phase: "1-analysis",
      priority: "high",
      badge: "Step 1 · Context"
    });
    addRec({
      skill: "/bmad-product-brief",
      fullCommand: `/bmad-product-brief "Create a Product Brief for ${projectName} capturing target users, core problem statement, value proposition, and MVP scope"`,
      title: "Capture Product Vision in a Product Brief",
      rationale: "Phase 1 discovery grounds your product goals before writing detailed functional requirements.",
      phase: "1-analysis",
      priority: "high",
      badge: "Step 2 · Brief"
    });
    addRec({
      skill: "/bmad-prd",
      fullCommand: `/bmad-prd "Create the Product Requirements Document (PRD) for ${projectName} (${techStack}) with functional requirements and measurable success criteria"`,
      title: "Author the Product Requirements Document (PRD)",
      rationale: "Defines the functional and non-functional requirements that Architecture and Epics/Stories will build from.",
      phase: "2-planning",
      priority: "medium",
      badge: "Step 3 · Planning"
    });
    addRec({
      skill: "/bmad-ux",
      fullCommand: `/bmad-ux "Create DESIGN.md and EXPERIENCE.md UX specifications for ${projectName} covering visual tokens, layout patterns, and key user journeys"`,
      title: "Design the Application UI/UX System",
      rationale: "Captures visual design and interaction specifications before implementation begins.",
      phase: "2-planning",
      priority: "medium",
      badge: "Step 4 · UX"
    });
    return recs;
  }

  // 3. Analyze the latest prompt & assistant response semantics
  // Upstream skill installs (.agents/skills, .zcode/skills, skills-lock.json) never trigger recommendations.
  const touchedFiles = (persisted.recentTouchedFiles || []).filter((p) => !isUpstreamSkillInstallPath(p));
  const turnText = `${persisted.lastUserPrompt || ""} ${persisted.lastAssistantMessage || ""} ${touchedFiles.join(" ")}`.toLowerCase();

  if (/ux|ui|xaml|css|html|design|theme|fluent|layout|view|vue|contrast/i.test(turnText)) {
    addRec({
      skill: "/bmad-ux",
      fullCommand: `/bmad-ux "Enhance the UI/UX design of ${projectName} focusing on ${templateContext.uxFocus}"`,
      title: "Refine & Synchronize UX Design Specifications",
      rationale: "Your recent activity relates to UI/UX components. Use /bmad-ux with a concrete prompt to evolve DESIGN.md and EXPERIENCE.md alongside the UI views.",
      phase: "2-planning",
      priority: "high",
      badge: "Post-Prompt Match"
    });
  }

  if (/build|implement|feature|story|code|edit|write|fix|refactor/i.test(turnText) || touchedFiles.length > 0) {
    const touchedLabel =
      touchedFiles.length > 0
        ? `changes in ${touchedFiles.slice(0, 3).map((p) => basename(p)).join(", ")}`
        : `recent implementation in ${projectName} (${templateContext.activeFocus})`;
    addRec({
      skill: "/bmad-code-review",
      fullCommand: `/bmad-code-review "Review ${touchedLabel} for edge cases, architectural compliance, and verification gaps"`,
      title: "Run Multi-Lens Code Review on Recent Changes",
      rationale: "Review recent code and document changes for edge cases, regressions, and verification gaps in a fresh conversation before wrapping up.",
      phase: "4-implementation",
      priority: "high",
      badge: "Quality Gate"
    });
  }

  // 4. Built stories awaiting sign-off, unrefined epic gates, and open unblocked stories
  const builtPendingStories = allStories.filter((s) => s.smartStatus === "built");
  for (const st of builtPendingStories.slice(0, 2)) {
    const hasOpenReview = (st.reviewFindings?.openCount || 0) > 0;
    const signOffCmd = catalog?.isV7
      ? (hasOpenReview
          ? resolveInstalledCommand(catalog, "bmad-code-review", "bmad-walkthrough", "bmad")
          : resolveInstalledCommand(catalog, "bmad-walkthrough", "bmad-code-review", "bmad"))
      : (hasOpenReview ? "/bmad-code-review" : "/bmad-walkthrough");
    if (signOffCmd) {
      const findingNote = hasOpenReview
        ? ` (${st.reviewFindings.openCount} open Code Review finding(s): ${st.reviewFindings.decisionCount} decision, ${st.reviewFindings.patchCount} patch)`
        : "";
      const hitlNote = st.hitl ? " [HITL Gate]" : "";
      addRec({
        skill: signOffCmd,
        fullCommand:
          signOffCmd === "/bmad-code-review"
            ? `/bmad-code-review "Review built story ${st.id} (${st.title})${findingNote} and verify sign-off before marking done"`
            : `/bmad-walkthrough "Walk through built story ${st.id} (${st.title}) and confirm sign-off before marking done"`,
        title: hasOpenReview
          ? `Review Built Story Findings: ${st.id} — ${st.title}`
          : `Sign Off Built Story: ${st.id} — ${st.title}`,
        rationale: `Story ${st.id} in '${st.epicTitle}' is marked 'built' and awaiting human sign-off before counting as done.${findingNote}${hitlNote}`,
        phase: "4-implementation",
        priority: "high",
        badge: st.hitl ? "HITL Gate · Awaiting Sign-Off" : "Awaiting Sign-Off"
      });
    }
  }

  const unrefinedEpicList = epics.filter((e) => e.refined === false && e.smartStatus !== "done");
  const unrefinedSlugs = new Set(unrefinedEpicList.map((e) => e.slug));
  for (const ep of unrefinedEpicList.slice(0, 2)) {
    const inceptionCmd = catalog?.isV7
      ? resolveInstalledCommand(catalog, "bmad-agent-po", "bmad-facilitate", "bmad")
      : "/bmad-agent-po";
    if (inceptionCmd) {
      addRec({
        skill: inceptionCmd,
        fullCommand: `${inceptionCmd} "Run Epic Inception to refine ${ep.title} (${ep.slug}) into ready stories before coding"`,
        title: `Refine Unrefined Epic (Epic Inception): ${ep.title}`,
        rationale: `Epic '${ep.title}' has refined: false. Run Epic Inception before building provisional entries.`,
        phase: "3-solutioning",
        priority: "high",
        badge: "Epic Gate"
      });
    }
  }

  const openStories = allStories
    .filter(
      (s) =>
        s.smartStatus !== "done" &&
        s.smartStatus !== "built" &&
        s.smartStatus !== "dropped" &&
        !unrefinedSlugs.has(s.epicSlug)
    )
    .sort((a, b) => Number(Boolean(a.isBlocked)) - Number(Boolean(b.isBlocked)));
  const unblockedOpen = openStories.filter((s) => !s.isBlocked);
  const candidateOpen = unblockedOpen.length > 0 ? unblockedOpen : openStories;
  for (const st of candidateOpen.slice(0, 2)) {
    const reviewNote =
      (st.reviewFindings?.openCount || 0) > 0
        ? ` Open Code Review findings: ${st.reviewFindings.openCount} (${st.reviewFindings.decisionCount} decision, ${st.reviewFindings.patchCount} patch).`
        : "";
    const blockerNote =
      st.isBlocked && st.waitingOn?.length
        ? ` Blocked waiting on: ${st.waitingOn.join(", ")}.`
        : st.isBlocked && st.blockedReason
          ? ` Blocked: ${st.blockedReason}.`
          : "";
    const hitlNote = st.hitl ? " Flagged HITL Gate." : "";
    const badge = st.isBlocked
      ? "Blocked"
      : st.hitl
        ? "HITL Gate"
        : st.smartStatus === "review"
          ? "Smart Alert"
          : "Next Story";
    addRec({
      skill: "/bmad-build",
      fullCommand: `/bmad-build "Complete and verify ${st.id} (${st.title}): ${st.description || st.verify || "ensure all acceptance criteria and automated tests pass at 100%"}"`,
      title: `${st.smartStatus === "review" ? "Resolve Review Item" : st.isBlocked ? "Blocked Story" : "Build Next Story"}: ${st.id} — ${st.title}`,
      rationale: `${st.smartEvidence || `Story ${st.id} in '${st.epicTitle}' is currently marked '${st.smartStatus}'.`}${reviewNote}${blockerNote}${hitlNote}`,
      phase: "4-implementation",
      priority: st.isBlocked ? "low" : st.smartStatus === "review" || st.hitl ? "high" : "medium",
      badge
    });
  }

  // 5. Always include a concrete /bmad-ux recommendation tailored to the workspace
  addRec({
    skill: "/bmad-ux",
    fullCommand: `/bmad-ux "Enhance the UI/UX of ${projectName} by auditing ${templateContext.uxFocus} and refining interaction ergonomics"`,
    title: "Enhance Application UI/UX & Interaction Flows",
    rationale: "Guides Sally (UX Designer) to refine DESIGN.md and EXPERIENCE.md with concrete ergonomic and visual improvements.",
    phase: "2-planning",
    priority: "medium",
    badge: "UX Companion"
  });

  // 6. Sprint Planning / Tracker Reconciliation
  addRec({
    skill: "/bmad-sprint-planning",
    fullCommand: `/bmad-sprint-planning "Validate sprint status for ${projectName}, reconcile tracker statuses with delivered epics and stories, and report open risks"`,
    title: "Synchronize Sprint Status & Reconcile Trackers",
    rationale: "Reconciles static tracker entries with the smart-detected completion across epics, story plans, and git commits.",
    phase: "3-solutioning",
    priority: "medium",
    badge: "Tracker Sync"
  });

  if (draftDocs.length > 0 && catalog?.isV7) {
    const d = draftDocs[0];
    const draftCmd = resolveInstalledCommand(catalog, "bmad-facilitate", "bmad-agent-po", "bmad");
    if (draftCmd) {
      addRec({
        skill: draftCmd,
        fullCommand: `${draftCmd} "Continue the draft ${d.title} (${d.relPath}) and resolve its ${d.openSectionCount} open section(s)"`,
        title: `Continue Draft: ${d.title}`,
        rationale: `${d.relPath} is still status: draft with ${d.openSectionCount} open section(s).`,
        phase: "2-planning",
        priority: "high",
        badge: "Draft Continuation"
      });
    }
  }

  // 7. Retrospective or Walkthrough
  const epicWithoutRetro = epics.find((e) => e.smartStatus === "done" && !e.hasRetrospective);
  if (epicWithoutRetro) {
    addRec({
      skill: "/bmad-retrospective",
      fullCommand: `/bmad-retrospective "Run an evidence-backed retrospective on ${epicWithoutRetro.title} (${epicWithoutRetro.slug}) and record lessons learned"`,
      title: `Run Retrospective for Completed Epic: ${epicWithoutRetro.title}`,
      rationale: "All stories in this epic are complete, but no *-retrospective.md artifact was found yet.",
      phase: "4-implementation",
      priority: "next-step",
      badge: "Phase Closure"
    });
  } else {
    addRec({
      skill: "/bmad-walkthrough",
      fullCommand: `/bmad-walkthrough "Walk me through the recent implementation and architecture changes in ${projectName} (${templateContext.activeFocus})"`,
      title: "Guided Walkthrough of Recent Delivery",
      rationale: "Generates a structured human-review walkthrough covering recent commits, key touchpoints, and verification steps.",
      phase: "4-implementation",
      priority: "next-step",
      badge: "Human Review"
    });
  }

  return recs.slice(0, 7);
}

export function resolveWorkspaceArtifactPath(workspaceRoot, relPath) {
  const rootResolved = resolve(workspaceRoot);
  const raw = String(relPath ?? "").trim();
  if (!raw) {
    throw new Error("Artifact path must be a non-empty workspace-relative path.");
  }
  if (raw.includes("\0")) {
    throw new Error("Artifact path must stay within the workspace root.");
  }

  const slashNormalized = raw.replace(/\\/g, "/");
  if (/^[a-zA-Z]:(?![/])/.test(slashNormalized)) {
    throw new Error("Artifact path must stay within the workspace root.");
  }

  const authorizedRoots = resolveAuthorizedRoots(rootResolved);
  let full = resolve(rootResolved, slashNormalized);
  let authRoot = authorizedRoots.find((r) => {
    const rel = relative(r, full);
    return rel && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
  });
  if (!existsSync(full) && !isAbsolute(slashNormalized) && !/^[a-zA-Z]:/.test(slashNormalized)) {
    for (const candidateRoot of authorizedRoots) {
      const candidateFull = resolve(candidateRoot, slashNormalized);
      const rel = relative(candidateRoot, candidateFull);
      if (rel && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel) && existsSync(candidateFull)) {
        full = candidateFull;
        authRoot = candidateRoot;
        break;
      }
    }
  }
  const baseRoot = authRoot || rootResolved;
  const normalizedRel = relative(baseRoot, full).replace(/\\/g, "/");
  if (
    !normalizedRel ||
    normalizedRel === ".." ||
    normalizedRel.startsWith("../") ||
    isAbsolute(normalizedRel)
  ) {
    throw new Error("Artifact path must stay within the workspace root.");
  }

  if (!existsSync(full)) {
    throw new Error(`Artifact not found: ${normalizedRel}`);
  }
  const st = statSync(full);
  if (!st.isFile()) {
    throw new Error(`Artifact path must refer to a file: ${normalizedRel}`);
  }

  const rootReal = realpathSync(baseRoot);
  const fullReal = realpathSync(full);
  const realRel = relative(rootReal, fullReal).replace(/\\/g, "/");
  if (!realRel || realRel === ".." || realRel.startsWith("../") || isAbsolute(realRel)) {
    throw new Error("Artifact path must stay within the workspace root.");
  }

  return {
    relPath: normalizedRel,
    fullPath: full,
    root: baseRoot,
    stat: st
  };
}

export function inspectWorkspaceArtifact(workspaceRoot, relPath) {
  const { relPath: cleanRel, fullPath: full, root: gitRoot, stat: st } = resolveWorkspaceArtifactPath(workspaceRoot, relPath);
  const text = safeReadText(full, SCAN_LIMITS.heuristicReadBytes);
  const meta = parseFrontmatter(text);

  // Compute Git Diff: 1) Working tree / staged diff vs HEAD, 2) Most recent commit diff, 3) Synthetic new-file diff
  let diffSource = "Working tree diff vs HEAD";
  let diff = runGitCapture(gitRoot, ["diff", "--relative", "HEAD", "--", cleanRel], GIT_CAPTURE_TIMEOUT_MS).trim();

  if (!diff) {
    diff = runGitCapture(
      gitRoot,
      [
        "log",
        "--relative",
        "-n",
        "1",
        "-p",
        "--format=commit %h (%cr) — %s%nAuthor: %an <%ae>%nDate:   %ad",
        "--",
        cleanRel
      ],
      GIT_CAPTURE_TIMEOUT_MS
    ).trim();
    if (diff) {
      diffSource = "Last commit diff (working tree is clean)";
    }
  }

  if (!diff) {
    const previewLines = text.split(/\r?\n/).slice(0, 220);
    diffSource = "Untracked / New Artifact Diff";
    diff = [
      `--- /dev/null`,
      `+++ b/${cleanRel}`,
      `@@ -0,0 +1,${previewLines.length} @@`,
      ...previewLines.map((l) => `+${l}`)
    ].join("\n");
  }

  if (diff.length > 24000) {
    diff = diff.slice(0, 24000) + "\n\n... [diff truncated]";
  }

  return {
    relPath: cleanRel,
    name: basename(full),
    size: st.size,
    mtimeMs: st.mtimeMs,
    lastModifiedIso: new Date(st.mtimeMs).toISOString(),
    meta,
    diff,
    diffSource,
    preview: text.slice(0, 12000),
    truncated: text.length > 12000
  };
}

// Desktop-open budget for launching artifacts in external editors (C11).
const OPEN_EXTERNAL_TIMEOUT_MS = 3000;

export function openWorkspaceArtifactExternally(workspaceRoot, relPath, deps = {}) {
  const { relPath: cleanRel, fullPath: full } = resolveWorkspaceArtifactPath(workspaceRoot, relPath);
  const platform = deps.platform || process.platform;
  const runExecFileSync = deps.execFileSync || execFileSync;
  const openMethod =
    platform === "win32"
      ? "cmd /c start"
      : platform === "darwin"
        ? "open"
        : "xdg-open";
  try {
    if (platform === "win32") {
      runExecFileSync("cmd.exe", ["/c", "start", "", full], {
        timeout: OPEN_EXTERNAL_TIMEOUT_MS,
        windowsHide: true,
        stdio: "ignore"
      });
    } else if (platform === "darwin") {
      runExecFileSync("open", [full], { timeout: OPEN_EXTERNAL_TIMEOUT_MS, stdio: "ignore" });
    } else {
      runExecFileSync("xdg-open", [full], { timeout: OPEN_EXTERNAL_TIMEOUT_MS, stdio: "ignore" });
    }
    return { opened: true, relPath: cleanRel, fullPath: full, openMethod };
  } catch (err) {
    return {
      opened: false,
      relPath: cleanRel,
      fullPath: full,
      openMethod,
      error: errorMessage(err)
    };
  }
}

// Single source for the sprint-status.yaml `development_status:` section header
// match (used by both the in-place status rewrite pass and the numeric
// header-counter pass below). Deliberately more tolerant than the stricter
// variant inside parseSprintStatusYaml, whose behavior must not change here.
const DEV_STATUS_SECTION_RE = /^development_status:\s*(?:#.*)?$/;

function updateSummaryCommentHeaders(lines, doneCount, totalCount) {
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const remaining = Math.max(0, totalCount - doneCount);
  for (let j = 0; j < Math.min(25, lines.length); j++) {
    const compMatch = /^(\s*)#\s*Completed Stories:\s*\d+/i.exec(lines[j]);
    if (compMatch) {
      lines[j] = `${compMatch[1]}# Completed Stories: ${doneCount} of ${totalCount} (Reconciled by BMAD Companion)`;
      continue;
    }
    const remMatch = /^(\s*)#\s*Remaining Backlog:\s*\d+/i.exec(lines[j]);
    if (remMatch) {
      lines[j] = `${remMatch[1]}# Remaining Backlog: ${remaining} stories`;
      continue;
    }
    const pctMatch = /^(\s*)#\s*Progress:\s*\d+%/i.exec(lines[j]);
    if (pctMatch) {
      lines[j] = `${pctMatch[1]}# Progress: ${pct}% (${doneCount}/${totalCount} stories)`;
    }
  }
}

export function reconcileWorkspaceTrackers(workspaceRoot, options = {}) {
  if (!workspaceRoot || typeof workspaceRoot !== "string") {
    throw new Error("reconcileWorkspaceTrackers requires a non-empty workspaceRoot string");
  }
  const dryRun = options.dryRun === true || options.dryRun === "true";
  const makeBackup = options.backup !== false && options.backup !== "false";
  const target = options.target || "all"; // "all" | "v6-yaml" | "v7-tickets"
  if (!["all", "v6-yaml", "v7-tickets"].includes(target)) {
    throw new Error(`Invalid target '${target}': must be one of 'all', 'v6-yaml', 'v7-tickets'`);
  }
  const rootResolved = resolve(workspaceRoot);

  const initialScan = scanBmadWorkspace(workspaceRoot);
  const changes = [];
  const updatedFiles = new Set();

  const storyStatusMap = new Map();
  const storyEvidenceMap = new Map();
  const storyByOverrideKey = new Map();
  const storyByKey = new Map();
  for (const epic of initialScan.epics) {
    storyStatusMap.set(epic.id, epic.smartStatus);
    storyStatusMap.set(epic.slug, epic.smartStatus);
    for (const story of epic.stories) {
      storyStatusMap.set(story.key, story.smartStatus);
      if (story.id) storyStatusMap.set(story.id, story.smartStatus);
      if (story.overrideKey) storyByOverrideKey.set(story.overrideKey, story);
      if (story.key) storyByKey.set(story.key, story);
      const reason = story.smartReason || story.smartEvidence;
      if (reason) {
        storyEvidenceMap.set(story.key, reason);
        if (story.id) storyEvidenceMap.set(story.id, reason);
      }
    }
  }

  function isConfinedTrackerFile(filePath) {
    const rel = relative(rootResolved, resolve(filePath)).replace(/\\/g, "/");
    return Boolean(rel && rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel));
  }

  // OQ-C closed: the reconcile walk uses the same bounded envelope as the
  // scanner (AD-7) instead of the legacy depth-6 root walk. The scanner walks
  // _bmad-output/ and docs/ starting one level inside the workspace root, so
  // those subtrees are walked from their own roots at SCAN_LIMITS.maxDepth
  // (artifact-tree parity with the scanner); a bounded root walk at
  // SCAN_LIMITS.maxDepth additionally covers legacy shallow trackers outside
  // those artifact trees.
  const candidateWalks = [
    walkFiles(workspaceRoot, workspaceRoot, SCAN_LIMITS.maxDepth),
    walkFiles(join(workspaceRoot, "_bmad-output"), workspaceRoot, SCAN_LIMITS.maxDepth),
    walkFiles(join(workspaceRoot, "docs"), workspaceRoot, SCAN_LIMITS.maxDepth)
  ];
  const seenCandidatePaths = new Set();
  const candidateFiles = [];
  for (const cf of candidateWalks.flat()) {
    if (
      seenCandidatePaths.has(cf.fullPath) ||
      cf.relPath.includes("node_modules/") ||
      cf.relPath.startsWith(".zcode/") ||
      cf.relPath.startsWith(".test-home/") ||
      !isConfinedTrackerFile(cf.fullPath)
    ) {
      continue;
    }
    seenCandidatePaths.add(cf.fullPath);
    candidateFiles.push(cf);
  }

  // 1. Reconcile BMAD v6 YAML files (sprint-status.yaml / sprint-status.yml)
  if (target === "all" || target === "v6-yaml") {
    const yamlFiles = candidateFiles
      .filter((cf) => cf.name === "sprint-status.yaml" || cf.name === "sprint-status.yml")
      .map((cf) => cf.fullPath);

    for (const yPath of yamlFiles) {
      const rel = relative(workspaceRoot, yPath).replace(/\\/g, "/");
      const text = safeReadText(yPath, 500000);
      if (!text || !text.includes("development_status:")) continue;

      const eol = text.includes("\r\n") ? "\r\n" : "\n";
      const lines = text.split(/\r?\n/);
      let fileModified = false;
      const newLines = [];
      let inDevStatus = false;
      let doneCount = 0;
      let totalCount = 0;

      for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        if (DEV_STATUS_SECTION_RE.test(line.trim())) {
          inDevStatus = true;
          newLines.push(line);
          continue;
        }

        if (inDevStatus) {
          if (/^[a-zA-Z0-9_-]+:/.test(line) && !line.startsWith(" ") && !line.startsWith("\t")) {
            inDevStatus = false;
          } else {
            const m = /^(\s*)([a-zA-Z0-9_.\u00C0-\u017F-]+):\s*(['"]?)([a-zA-Z0-9_-]+)\3(\s*(?:#.*)?)$/.exec(line);
            if (m) {
              const [, indent, key, quote, currentVal, comment] = m;
              const isEpicKey = /^epic-\d+/.test(key);
              const isStoryKey = !isEpicKey && !key.endsWith("-retrospective") && (/^\d+-\d+-/.test(key) || storyByKey.has(key));
              if (isStoryKey) {
                totalCount++;
              }
              const targetStatus = storyStatusMap.get(key);
              if (targetStatus && normalizeStatus(currentVal) !== targetStatus) {
                fileModified = true;
                changes.push({
                  file: rel,
                  type: "v6-yaml",
                  key,
                  oldStatus: currentVal,
                  newStatus: targetStatus,
                  reason: storyEvidenceMap.get(key) || "Code and artifact verification confirms completion"
                });
                const commentPart =
                  comment && comment.includes("#")
                    ? comment
                    : `${comment || ""} # Reconciled by BMAD Companion (${targetStatus})`;
                line = `${indent}${key}: ${quote}${targetStatus}${quote}${commentPart}`;
                if (targetStatus === "done" && isStoryKey) doneCount++;
              } else if (normalizeStatus(currentVal) === "done" && isStoryKey) {
                doneCount++;
              }
            }
          }
        }

        // Update last_updated timestamp in header
        if (!inDevStatus && /^(\s*last_updated:\s*)([^#\r\n]*?)(\s*(?:#.*)?)$/.test(line)) {
          const nowStr = new Date().toISOString().replace("T", " ").slice(0, 16);
          line = line.replace(/^(\s*last_updated:\s*)([^#\r\n]*?)(\s*(?:#.*)?)$/, (_, p1, _old, p3) => `${p1}${nowStr}${p3}`);
        }

        newLines.push(line);
      }

      if (fileModified) {
        const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
        const remaining = Math.max(0, totalCount - doneCount);
        updateSummaryCommentHeaders(newLines, doneCount, totalCount);

        let beforeDevStatus = true;
        for (let j = 0; j < newLines.length; j++) {
          if (DEV_STATUS_SECTION_RE.test(newLines[j].trim())) {
            beforeDevStatus = false;
            continue;
          }
          if (!beforeDevStatus) continue;
          if (/^(\s*(?:completed_stories|done_stories):\s*)\d+(\s*(?:#.*)?)$/.test(newLines[j])) {
            newLines[j] = newLines[j].replace(/^(\s*(?:completed_stories|done_stories):\s*)\d+(\s*(?:#.*)?)$/, `$1${doneCount}$2`);
          } else if (/^(\s*remaining_stories:\s*)\d+(\s*(?:#.*)?)$/.test(newLines[j])) {
            newLines[j] = newLines[j].replace(/^(\s*remaining_stories:\s*)\d+(\s*(?:#.*)?)$/, `$1${remaining}$2`);
          } else if (/^(\s*total_stories:\s*)\d+(\s*(?:#.*)?)$/.test(newLines[j])) {
            newLines[j] = newLines[j].replace(/^(\s*total_stories:\s*)\d+(\s*(?:#.*)?)$/, `$1${totalCount}$2`);
          } else if (/^(\s*progress_pct:\s*)\d+(\s*(?:#.*)?)$/.test(newLines[j])) {
            newLines[j] = newLines[j].replace(/^(\s*progress_pct:\s*)\d+(\s*(?:#.*)?)$/, `$1${pct}$2`);
          }
        }

        updatedFiles.add(rel);
        if (!dryRun) {
          try {
            if (makeBackup) {
              writeFileSync(`${yPath}.bak`, text, "utf8");
            }
            writeFileSync(yPath, newLines.join(eol), "utf8");
          } catch (err) {
            throw new Error(`Failed to reconcile v6 YAML tracker '${rel}': ${errorMessage(err)}`);
          }
        }
      }
    }
  }

  // 2. Reconcile BMAD v7 trackers:
  //    - In real v7 trees (`v7-configured` / `v7-stale`, AD-24), tickets.toml is owned by tickets.py
  //      (never inject `status =` into [[entry]]), so reconcile `plan-*.md` frontmatter with `.bak` safety.
  //    - In non-v7 legacy `tickets.toml` fixtures (C5), preserve the exact legacy tickets.toml reconciler.
  const v7Mode = initialScan.v7Context?.workspaceMode || "";
  const isV7Tree = v7Mode === "v7-configured" || v7Mode === "v7-stale";
  const builtStories = [];
  for (const epic of initialScan.epics) {
    for (const story of epic.stories) {
      if (story.smartStatus === "built") {
        builtStories.push(story.overrideKey || story.key);
      }
    }
  }

  if (target === "all" || target === "v7-tickets") {
    if (isV7Tree) {
      const authorizedRoots = resolveAuthorizedRoots(workspaceRoot, initialScan.v7Context?.outputFolder || "");
      for (const epic of initialScan.epics) {
        if (epic.initiativeId === "bmad-v6-sprint") continue;
        for (const story of epic.stories) {
          if (story.smartStatus === "built" && story.declaredStatus === "built") continue;
          if (!story.planPath || story.smartStatus === story.declaredStatus) continue;
          const planBaseRoot = existsSync(resolve(workspaceRoot, story.planPath))
            ? workspaceRoot
            : authorizedRoots.find((r) => existsSync(resolve(r, story.planPath))) || workspaceRoot;
          const planFullPath = resolve(planBaseRoot, story.planPath);
          let realConfined = false;
          try {
            const planReal = realpathSync(planFullPath);
            realConfined = authorizedRoots.some((r) => {
              try {
                return isSubPath(realpathSync(r), planReal);
              } catch {
                return isSubPath(r, planReal);
              }
            });
          } catch {}
          const confined =
            (isConfinedTrackerFile(planFullPath) ||
              authorizedRoots.some((r) => isSubPath(r, planFullPath))) &&
            realConfined;
          if (!confined || !existsSync(planFullPath)) continue;
          if (/(?:^plan-.*|-plan)\.md$/i.test(basename(planFullPath)) === false && !story.planPath.endsWith(".md")) {
            continue;
          }
          try {
            const res = reconcileV7PlanFrontmatter(planFullPath, story.smartStatus, { dryRun, makeBackup });
            if (res.modified) {
              const relPlan = relative(planBaseRoot, planFullPath).replace(/\\/g, "/");
              updatedFiles.add(relPlan);
              changes.push({
                file: relPlan,
                type: "v7-plan",
                key: story.overrideKey || story.key,
                oldStatus: res.oldStatus,
                newStatus: res.newStatus,
                reason: story.smartReason || story.smartEvidence || "V7 plan frontmatter reconciled with verified status"
              });
            }
          } catch (err) {
            throw new Error(`Failed to reconcile v7 plan '${story.planPath}': ${errorMessage(err)}`);
          }
        }
      }
    } else {
    const ticketsFiles = candidateFiles.filter((cf) => cf.name === "tickets.toml");

    for (const tf of ticketsFiles) {
      const rel = relative(workspaceRoot, tf.fullPath).replace(/\\/g, "/");
      const text = safeReadText(tf.fullPath, 500000);
      if (!text || !text.includes("[[entry]]")) continue;

      const eol = text.includes("\r\n") ? "\r\n" : "\n";
      const epicSlugMatch = /(?:^|\/)(epic-[^/]+)\/(?:tickets\/)?tickets\.toml$/.exec(rel);
      const epicSlug = epicSlugMatch ? epicSlugMatch[1] : null;

      let fileModified = false;
      const lines = text.split(/\r?\n/);

      // Partition into header lines and [[entry]] / [[...]] sections
      const sections = [];
      let currentSection = { kind: "header", lines: [] };
      for (const line of lines) {
        const trimmed = line.trim();
        if (/^\[\[entry\]\]\s*(?:#.*)?$/.test(trimmed)) {
          sections.push(currentSection);
          currentSection = { kind: "entry", lines: [line] };
        } else if (/^\[\[.+\]\]\s*(?:#.*)?$/.test(trimmed)) {
          sections.push(currentSection);
          currentSection = { kind: "other", lines: [line] };
        } else {
          currentSection.lines.push(line);
        }
      }
      sections.push(currentSection);

      let doneCount = 0;
      let totalCount = 0;

      for (const sec of sections) {
        if (sec.kind !== "entry") continue;
        totalCount++;

        let entryId = null;
        let v6Key = null;
        let statusLineIdx = -1;
        let statusMatch = null;
        let anchorLineIdx = 0;
        let blockIndent = "";

        for (let idx = 1; idx < sec.lines.length; idx++) {
          const line = sec.lines[idx];
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;

          const idm = /^(\s*)id\s*=\s*(\d+)(?:\s*(?:#.*)?)$/.exec(line);
          if (idm) {
            entryId = Number(idm[2]);
            blockIndent = idm[1];
            anchorLineIdx = idx;
            continue;
          }

          const v6m = /^(\s*)v6_key\s*=\s*["']([^"']+)["'](?:\s*(?:#.*)?)$/.exec(line);
          if (v6m) {
            v6Key = v6m[2];
            if (!blockIndent) blockIndent = v6m[1];
            anchorLineIdx = idx;
            continue;
          }

          const titlem = /^(\s*)title\s*=/.exec(line);
          if (titlem) {
            if (!blockIndent) blockIndent = titlem[1];
            anchorLineIdx = idx;
          }

          const sm = /^(\s*)status\s*=\s*(["'])([^"']*)\2(\s*(?:#.*)?)$/.exec(line);
          if (sm) {
            statusLineIdx = idx;
            statusMatch = sm;
          }
        }

        const matchedStory =
          (epicSlug && entryId !== null ? storyByOverrideKey.get(`${epicSlug}#${entryId}`) : null) ||
          (v6Key ? storyByKey.get(v6Key) : null) ||
          null;

        const targetStatus = matchedStory
          ? matchedStory.smartStatus
          : v6Key
            ? storyStatusMap.get(v6Key)
            : null;

        const currentStatusRaw = statusMatch ? statusMatch[3] : null;
        const changeKey = v6Key || (matchedStory ? matchedStory.key : epicSlug && entryId !== null ? `${epicSlug}#${entryId}` : null);
        const reason =
          (matchedStory && (matchedStory.smartReason || matchedStory.smartEvidence)) ||
          (changeKey && storyEvidenceMap.get(changeKey)) ||
          "V7 tickets.toml reconciled with code reality";

        let effectiveStatus = currentStatusRaw || "backlog";

        if (targetStatus && changeKey) {
          if (statusLineIdx >= 0) {
            if (normalizeStatus(currentStatusRaw) !== targetStatus) {
              const [, indent, quote, , comment] = statusMatch;
              sec.lines[statusLineIdx] = `${indent}status = ${quote}${targetStatus}${quote}${comment || ""}`;
              fileModified = true;
              changes.push({
                file: rel,
                type: "v7-tickets",
                key: changeKey,
                oldStatus: currentStatusRaw,
                newStatus: targetStatus,
                reason
              });
              effectiveStatus = targetStatus;
            }
          } else if (targetStatus !== "backlog") {
            sec.lines.splice(anchorLineIdx + 1, 0, `${blockIndent}status = "${targetStatus}"`);
            fileModified = true;
            changes.push({
              file: rel,
              type: "v7-tickets",
              key: changeKey,
              oldStatus: "unspecified",
              newStatus: targetStatus,
              reason
            });
            effectiveStatus = targetStatus;
          }
        }

        if (normalizeStatus(effectiveStatus) === "done") {
          doneCount++;
        }
      }

      if (fileModified) {
        if (sections[0]?.kind === "header") {
          updateSummaryCommentHeaders(sections[0].lines, doneCount, totalCount);
        }
        const newLines = sections.flatMap((sec) => sec.lines);
        updatedFiles.add(rel);
        if (!dryRun) {
          try {
            if (makeBackup) {
              writeFileSync(`${tf.fullPath}.bak`, text, "utf8");
            }
            writeFileSync(tf.fullPath, newLines.join(eol), "utf8");
          } catch (err) {
            throw new Error(`Failed to reconcile v7 tickets tracker '${rel}': ${errorMessage(err)}`);
          }
        }
      }
    }
    }
  }

  // 3. Record reconciliation audit log in .zcode/bmad-companion/reconciliation-log.json
  const reconciledAt = new Date().toISOString();
  const logEntry = {
    reconciledAt,
    dryRun,
    target,
    backup: makeBackup,
    changesCount: changes.length,
    updatedFiles: Array.from(updatedFiles),
    changes
  };

  if (!dryRun && changes.length > 0) {
    const logDir = join(workspaceRoot, ".zcode", "bmad-companion");
    if (!existsSync(logDir)) mkdirSync(logDir, { recursive: true });
    const logFile = join(logDir, "reconciliation-log.json");

    let existingLogs = [];
    try {
      if (existsSync(logFile)) existingLogs = JSON.parse(readFileSync(logFile, "utf8"));
    } catch {}
    if (!Array.isArray(existingLogs)) existingLogs = [];
    existingLogs.unshift(logEntry);
    try {
      writeFileSync(logFile, JSON.stringify(existingLogs.slice(0, 20), null, 2), "utf8");
    } catch (err) {
      throw new Error(`Failed to append reconciliation audit log '${relative(workspaceRoot, logFile).replace(/\\/g, "/")}': ${errorMessage(err)}`);
    }

    // OQ-F closed: clear only the storyOverrides keys actually reconciled in
    // this run (their statuses are now natively written into the trackers).
    // Map each change key (v6 key or epic-slug#num overrideKey) to its story
    // overrideKey, then replace storyOverrides wholesale with the remainder so
    // unrelated overrides survive. A plain `storyOverrides: {}` partial merge
    // would be a silent no-op under AD-3, hence options.replaceKeys.
    const reconciledOverrideKeys = new Set();
    for (const change of changes) {
      const changeKey = String(change.key || "");
      if (!changeKey) continue;
      if (STORY_OVERRIDE_KEY_RE.test(changeKey)) {
        reconciledOverrideKeys.add(changeKey);
      } else {
        const mappedOverrideKey = storyByKey.get(changeKey)?.overrideKey;
        if (mappedOverrideKey) reconciledOverrideKeys.add(mappedOverrideKey);
      }
    }
    const remainingOverrides = {};
    for (const [overrideKey, overrideEntry] of Object.entries(loadPersistedState(workspaceRoot).storyOverrides || {})) {
      if (!reconciledOverrideKeys.has(overrideKey)) {
        remainingOverrides[overrideKey] = overrideEntry;
      }
    }
    savePersistedState(
      workspaceRoot,
      {
        storyOverrides: remainingOverrides,
        lastReconciledAt: logEntry.reconciledAt
      },
      { replaceKeys: ["storyOverrides"] }
    );
  }

  const postScan = scanBmadWorkspace(workspaceRoot);

  return {
    reconciledAt: logEntry.reconciledAt,
    dryRun,
    target,
    changesCount: changes.length,
    updatedFiles: Array.from(updatedFiles),
    changes,
    builtStories,
    skippedBuiltCount: builtStories.length,
    before: {
      declaredOverallPct: initialScan.metrics.declaredOverallPct,
      smartOverallPct: initialScan.metrics.smartOverallPct,
      declaredDoneStories: initialScan.metrics.declaredDoneStories,
      smartDoneStories: initialScan.metrics.smartDoneStories
    },
    after: {
      declaredOverallPct: postScan.metrics.declaredOverallPct,
      smartOverallPct: postScan.metrics.smartOverallPct,
      declaredDoneStories: postScan.metrics.declaredDoneStories,
      smartDoneStories: postScan.metrics.smartDoneStories
    },
    newScan: postScan
  };
}

export async function reconcileWorkspaceTrackersLocked(workspaceRoot, options = {}) {
  const roots = resolveBmadRoots(workspaceRoot);
  const lockRoot = roots.effectiveRoot || resolve(workspaceRoot);
  return withWorkspaceMutationLock(lockRoot, () => reconcileWorkspaceTrackers(workspaceRoot, options));
}

// ============================================================================
// Multi-Task Execution Queue, Per-Task Model Selector & Workflow Generator
// ============================================================================

// --- Shared queue vocabulary ------------------------------------------------
// Single source of truth for queue enums, defaults, artifact paths, and
// prompt-shaping text so the queue view builder, the workflow compiler, and
// the action dispatcher never drift apart.

const VALID_QUEUE_ACTIONS = [
  "get",
  "add",
  "add-epic",
  "update-item",
  "retry-failed",
  "set-review-mode",
  "set-execution-mode",
  "set-split-config",
  "reorder",
  "remove",
  "clear",
  "start-queue",
  "start-task",
  "complete-task",
  "pause-queue",
  "generate-workflow"
];
const VALID_REVIEW_MODES = ["none", "quick", "thorough"];
const VALID_EXECUTION_MODES = ["dynamic-workflow", "separate-sessions"];
const VALID_TASK_PHASES = ["plan", "build"];
const VALID_TASK_STATUSES = ["queued", "running", "done", "failed", "skipped"];
const VALID_STORY_STATUSES = ["done", "built", "review", "in-progress", "backlog", "blocked", "dropped"];

const DEFAULT_REVIEW_MODE = "none";
const DEFAULT_EXECUTION_MODE = "dynamic-workflow";
const DEFAULT_SPLIT_PLAN_BUILD = true;
const FALLBACK_QUEUE_MODEL_ID = "new-provider/claude-sonnet-5-5-high";

// Generated queue workflow artifacts, workspace-root relative.
const QUEUE_WORKFLOW_REL_PATH = ".zcode/workflows/bmad-task-queue.dwf.ts";
const QUEUE_UPDATER_REL_PATH = ".zcode/bmad-companion/queue-step-updater.mjs";

// Actions that accept an explicit executionMode override, and actions that
// require regenerated workflow artifacts after mutating a non-empty queue.
const EXECUTION_MODE_ACTIONS = ["add", "add-epic", "set-execution-mode", "start-queue", "generate-workflow"];
const WORKFLOW_REGENERATION_ACTIONS = [
  "start-queue",
  "generate-workflow",
  "set-execution-mode",
  "set-split-config",
  "add",
  "add-epic",
  "update-item",
  "retry-failed",
  "set-review-mode",
  "reorder"
];

// Prompt grammar shared by buildEffectiveTaskPrompt and normalizeComparablePrompt.
const EXECUTION_POLICY_RE = /\s*\[Execution Policy:[^\]]*\]/gi;
const ROUTE_HINT_RE = /\s*\(route:\s*(?:oneshot|full),\s*review:\s*(?:none|quick|thorough)[^)]*\)/gi;
const PLAN_HALT_RE = /\s*Halt after planning\.?/gi;
const PLAN_ROUTE_HINT = " (route: full, review: none — planning step only; write ready-for-dev plan and halt)";

// Prompt shaping keyed by normalized reviewMode.
const EXECUTION_POLICY_SUFFIX_BY_REVIEW_MODE = {
  none: "[Execution Policy: oneshot route, skip multi-lens LLM review, verify via deterministic tests only]",
  quick: "[Execution Policy: oneshot route, single self-review pass, verify via deterministic tests]",
  thorough: "[Execution Policy: full route, multi-lens BMAD code review gate]"
};
const ROUTE_HINT_BY_REVIEW_MODE = {
  none: " (route: oneshot, review: none — skip review lenses, run deterministic verification commands only)",
  quick: " (route: oneshot, review: quick — single self-review pass)",
  thorough: " (route: full, review: thorough — multi-lens BMAD code review gate)"
};
const REVIEW_POLICY_DESC_BY_REVIEW_MODE = {
  none: "Token-saving mode (route=oneshot, review=none): implement directly in this session without spawning nested review subagents, run deterministic tests/checks directly, and leave the repository clean.",
  quick: "Quick review mode (route=oneshot, review=quick): implement directly, run deterministic verification commands, and perform one concise self-review pass.",
  thorough: "Thorough mode (route=full, review=thorough): follow full BMAD plan, implementation, verification, and review gates."
};

function normalizeReviewMode(value, fallback = DEFAULT_REVIEW_MODE) {
  if (VALID_REVIEW_MODES.includes(value)) return value;
  return VALID_REVIEW_MODES.includes(fallback) ? fallback : DEFAULT_REVIEW_MODE;
}

function normalizeExecutionMode(value) {
  return VALID_EXECUTION_MODES.includes(value) ? value : DEFAULT_EXECUTION_MODE;
}

function normalizeTaskPhase(value) {
  return VALID_TASK_PHASES.includes(value) ? value : null;
}

function isBuildQueueCandidate(prompt, skill = "") {
  const p = String(prompt || "").trim();
  const s = String(skill || "").trim();
  return /^\/bmad-build(?:-auto)?\b/i.test(p) || /^\/?bmad-build(?:-auto)?$/i.test(s);
}

function resolveDefaultModelId(availableModels = []) {
  return (
    availableModels.find((m) => m.current)?.id ||
    availableModels[0]?.id ||
    FALLBACK_QUEUE_MODEL_ID
  );
}

function resolveQueueSplitModels(rawQueue, availableModels = []) {
  const defaultModelId = resolveDefaultModelId(availableModels);
  const recommendedPlanner =
    recommendModelForBmadSkill("bmad-agent-architect", availableModels, "deep-reasoning")?.modelId || defaultModelId;
  const recommendedBuilder =
    recommendModelForBmadSkill("/bmad-build-auto", availableModels, "agentic-coding")?.modelId || defaultModelId;
  const rawPlanner = typeof rawQueue?.plannerModel === "string" ? rawQueue.plannerModel.trim() : "";
  const rawBuilder = typeof rawQueue?.builderModel === "string" ? rawQueue.builderModel.trim() : "";
  return {
    plannerModel: rawPlanner || null,
    builderModel: rawBuilder || null,
    effectivePlannerModel: rawPlanner || recommendedPlanner,
    effectiveBuilderModel: rawBuilder || recommendedBuilder
  };
}

function extractTaskPromptText(item) {
  return String(item?.prompt || item?.fullCommand || "").trim();
}

// Positional fallback id shared by the queue view builder and the workflow compiler.
function defaultQueueTaskId(idx) {
  return `qtask-${idx + 1}`;
}

// Default persisted taskQueue shape shared by loadPersistedState and
// savePersistedState (function declarations hoist; both run only after
// module evaluation, so the constants above are always initialized).
function createDefaultTaskQueueState() {
  return {
    status: "idle",
    executionMode: DEFAULT_EXECUTION_MODE,
    defaultReviewMode: DEFAULT_REVIEW_MODE,
    splitPlanBuild: DEFAULT_SPLIT_PLAN_BUILD,
    plannerModel: null,
    builderModel: null,
    activeTaskId: null,
    workflowPath: null,
    updatedAt: null,
    items: []
  };
}

// Durable ledger of finished recommendations. Queue items are cleared after a run,
// so matching against live queue items alone lets the keyword-driven fallback
// suggestions (UX refine, code review) reappear right after they were done.
const COMPLETED_REC_LEDGER_MAX = 50;
const COMPLETED_REC_TTL_MS = 24 * 60 * 60 * 1000;

function appendCompletedRecommendations(ledger, items, now) {
  const next = Array.isArray(ledger) ? [...ledger] : [];
  for (const it of items) {
    const prompt = normalizeComparablePrompt(it?.prompt || it?.effectivePrompt || "");
    const title = String(it?.title || "").trim().toLowerCase();
    if (!prompt && !title) continue;
    next.push({ title, prompt, completedAt: now });
  }
  return next.slice(-COMPLETED_REC_LEDGER_MAX);
}

// supersededAfterMs: an advisor override written after an entry completed is a
// deliberate re-recommendation, so it is not suppressed by that entry.
function isRecommendationInLedger(rec, ledger, nowMs, supersededAfterMs = 0) {
  if (!Array.isArray(ledger)) return false;
  const recPrompt = normalizeComparablePrompt(rec?.fullCommand || rec?.prompt || "");
  const recTitle = String(rec?.title || "").trim().toLowerCase();
  return ledger.some((entry) => {
    const completedMs = Date.parse(entry?.completedAt || "");
    if (!Number.isFinite(completedMs) || nowMs - completedMs > COMPLETED_REC_TTL_MS) return false;
    if (completedMs < supersededAfterMs) return false;
    if (recPrompt && entry.prompt && recPrompt === entry.prompt) return true;
    return Boolean(recTitle && entry.title && recTitle === entry.title);
  });
}

// True when an advisor recommendation refers to the same work as a completed
// queue item (matching normalized prompt or title). Shared by
// isRecommendationCompleted and the complete-task recommendation pruning.
function recommendationMatchesCompletedItem(rec, completedItem) {
  const recPrompt = normalizeComparablePrompt(rec?.fullCommand || rec?.prompt || "");
  const recTitle = String(rec?.title || "").trim().toLowerCase();
  const itemPrompt = normalizeComparablePrompt(completedItem?.prompt || completedItem?.effectivePrompt || "");
  const itemTitle = String(completedItem?.title || "").trim().toLowerCase();
  if (recPrompt && itemPrompt && recPrompt === itemPrompt) return true;
  if (recTitle && itemTitle && recTitle === itemTitle) return true;
  return false;
}

export function buildEffectiveTaskPrompt(item, defaultReviewMode = DEFAULT_REVIEW_MODE) {
  const basePrompt = typeof item === "string" ? item.trim() : extractTaskPromptText(item);
  const rawReviewMode = item && typeof item === "object" ? item.reviewMode : null;
  const taskPhase = item && typeof item === "object" ? normalizeTaskPhase(item.taskPhase) : null;
  const reviewMode = taskPhase === "plan" ? "none" : normalizeReviewMode(rawReviewMode, defaultReviewMode);
  if (!basePrompt) return "";

  const isBuildSkill = /^\/bmad-build(?:-auto)?\b/i.test(basePrompt);
  if (!isBuildSkill) {
    const cleanPrompt = basePrompt
      .replace(EXECUTION_POLICY_RE, "")
      .replace(ROUTE_HINT_RE, "")
      .replace(PLAN_HALT_RE, "")
      .trim();
    return `${cleanPrompt} ${EXECUTION_POLICY_SUFFIX_BY_REVIEW_MODE[reviewMode]}`;
  }

  // Upgrade /bmad-build to /bmad-build-auto when running unattended in a queue,
  // then strip all prior route hints, halt directives, and execution policies.
  const normalized = basePrompt
    .replace(/^\/bmad-build\b(?!-auto)/i, "/bmad-build-auto")
    .replace(ROUTE_HINT_RE, "")
    .replace(EXECUTION_POLICY_RE, "")
    .replace(PLAN_HALT_RE, "")
    .trim();

  if (taskPhase === "plan") {
    if (normalized.endsWith('"')) {
      const inner = normalized.slice(0, -1).trimEnd();
      const sep = /[.!?]$/.test(inner) ? " " : ". ";
      return `${inner}${sep}Halt after planning.${PLAN_ROUTE_HINT}"`;
    }
    const sep = /[.!?]$/.test(normalized) ? " " : ". ";
    return `${normalized}${sep}Halt after planning.${PLAN_ROUTE_HINT}`;
  }

  const routeHint = ROUTE_HINT_BY_REVIEW_MODE[reviewMode];
  if (normalized.endsWith('"')) {
    return `${normalized.slice(0, -1).trimEnd()}${routeHint}"`;
  }
  return `${normalized}${routeHint}`;
}

function buildPlanStepPrompt(rawPrompt) {
  const upgraded = String(rawPrompt || "")
    .trim()
    .replace(/^\/bmad-build\b(?!-auto)/i, "/bmad-build-auto");
  if (/^\/bmad-build-auto\s+"/i.test(upgraded)) {
    return upgraded.replace(/^(\/bmad-build-auto\s+)"(?:Plan(?::|\s+)\s*)?/i, '$1"Plan: ');
  }
  if (/^\/bmad-build-auto\b/i.test(upgraded)) {
    return upgraded.replace(/^(\/bmad-build-auto)\s*(?:Plan(?::|\s+)\s*)?/i, "$1 Plan: ");
  }
  return upgraded;
}

/**
 * Build the unattended launch instruction for one queued task in
 * separate-sessions mode. The queue runs as a handoff chain: the orchestrator
 * starts only the first task and ends its turn, and each finished task
 * session's Stop hook starts the next task with its own model. This avoids a
 * long-lived orchestrator turn that can be interrupted or left waiting on a
 * host approval prompt.
 */
export function buildTaskSessionLaunchInstructions(item) {
  const taskId = JSON.stringify(String(item?.id || ""));
  const model = JSON.stringify(String(item?.model || ""));
  const shapedPrompt = String(item?.effectivePrompt || buildEffectiveTaskPrompt(item || {}) || item?.prompt || "");
  const prompt = JSON.stringify(shapedPrompt);
  return [
    `1. Call CreateSession({ project: <the ListProjects entry for this workspace>, model: ${model}, prompt: ${prompt} }).`,
    `2. Call bmad_queue_manage({ action: "start-task", taskId: ${taskId}, sessionId: "<sessionId from the CreateSession result>" }).`,
    `3. Do not call WaitSessions and do not create sessions for later tasks. End your turn after step 2; the new task session continues the queue when it finishes.`,
    `If CreateSession fails or returns needs_attention without a sessionId, call bmad_queue_manage({ action: "complete-task", taskId: ${taskId}, failed: true, summary: "<blocker>" }) and stop with the blocker.`
  ].join("\n");
}

export function buildTaskQueueView(rawQueue, allStories = [], availableModels = []) {
  const q = rawQueue && typeof rawQueue === "object" ? rawQueue : {};
  const defaultModelId = resolveDefaultModelId(availableModels);
  const defaultReviewMode = normalizeReviewMode(q.defaultReviewMode);
  const executionMode = normalizeExecutionMode(q.executionMode);
  const splitPlanBuild = typeof q.splitPlanBuild === "boolean" ? q.splitPlanBuild : DEFAULT_SPLIT_PLAN_BUILD;
  const {
    plannerModel,
    builderModel,
    effectivePlannerModel,
    effectiveBuilderModel
  } = resolveQueueSplitModels(q, availableModels);

  const storyMapByOverride = new Map();
  const storyMapByEpicAndId = new Map();
  const storyMapById = new Map();
  for (const s of allStories) {
    if (s.overrideKey) storyMapByOverride.set(s.overrideKey, s);
    if (s.epicSlug && s.id) storyMapByEpicAndId.set(`${s.epicSlug}::${String(s.id)}`, s);
    if (s.id) storyMapById.set(String(s.id), s);
  }

  const rawItems = Array.isArray(q.items) ? q.items : [];
  const items = rawItems.map((it, idx) => {
    const taskPhase = normalizeTaskPhase(it.taskPhase);
    const reviewMode = taskPhase === "plan" ? "none" : normalizeReviewMode(it.reviewMode, defaultReviewMode);
    const fallbackItemModel =
      taskPhase === "plan"
        ? effectivePlannerModel
        : taskPhase === "build"
          ? effectiveBuilderModel
          : defaultModelId;
    const model = String(it.model || it.recommendedModel || fallbackItemModel).trim() || fallbackItemModel;
    const matchedStory =
      (it.overrideKey && storyMapByOverride.get(it.overrideKey)) ||
      (it.epicSlug && it.storyId && storyMapByEpicAndId.get(`${it.epicSlug}::${String(it.storyId)}`)) ||
      (it.storyId && storyMapById.get(String(it.storyId))) ||
      null;
    let status = VALID_TASK_STATUSES.includes(it.status) ? it.status : "queued";
    if (matchedStory && matchedStory.smartStatus === "done" && status === "queued" && !it.forceQueued) {
      status = "done";
    }
    const prompt = extractTaskPromptText(it);
    return {
      id: it.id || defaultQueueTaskId(idx),
      order: idx + 1,
      title: it.title || (matchedStory ? `Story ${matchedStory.id}: ${matchedStory.title}` : `Task ${idx + 1}`),
      skill: it.skill || "/bmad-build-auto",
      prompt,
      effectivePrompt: buildEffectiveTaskPrompt({ ...it, prompt, reviewMode, taskPhase }, defaultReviewMode),
      model,
      modelShort: model.split("/").pop(),
      reviewMode,
      ...(taskPhase ? { taskPhase } : {}),
      status,
      storyId: it.storyId || matchedStory?.id || null,
      overrideKey: it.overrideKey || matchedStory?.overrideKey || null,
      epicSlug: it.epicSlug || matchedStory?.epicSlug || null,
      storyStatus: matchedStory?.smartStatus || it.storyStatus || null,
      awaitingSignOff: Boolean(matchedStory ? matchedStory.smartStatus === "built" : it.awaitingSignOff),
      isBlocked: Boolean(matchedStory ? matchedStory.isBlocked : it.isBlocked),
      blockedBy: matchedStory?.waitingOn?.length ? matchedStory.waitingOn : (Array.isArray(it.blockedBy) ? it.blockedBy : []),
      hitl: Boolean(matchedStory ? matchedStory.hitl : it.hitl),
      reviewFindingsCount: matchedStory ? (matchedStory.reviewFindings?.openCount || 0) : (it.reviewFindingsCount || 0),
      verifyCommand: it.verifyCommand || matchedStory?.verify || "",
      sessionId: it.sessionId || null,
      startedAt: it.startedAt || null,
      completedAt: it.completedAt || null,
      resultSummary: it.resultSummary || null,
      ...(it.forceQueued && status === "queued" ? { forceQueued: true } : {})
    };
  });

  const activeTask =
    items.find((it) => it.id === q.activeTaskId && it.status === "running") ||
    items.find((it) => it.status === "running") ||
    null;
  const queuedItems = items.filter((it) => it.status === "queued");
  const completedItems = items.filter((it) => it.status === "done");
  const failedItems = items.filter((it) => it.status === "failed");

  let overallStatus = q.status || "idle";
  if (activeTask) {
    overallStatus = "running";
  } else if (items.length > 0 && queuedItems.length === 0 && completedItems.length > 0) {
    overallStatus = "completed";
  } else if (items.length === 0) {
    overallStatus = "idle";
  }

  const totalCount = items.length;
  const doneCount = completedItems.length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return {
    status: overallStatus,
    executionMode,
    defaultReviewMode,
    splitPlanBuild,
    plannerModel,
    builderModel,
    effectivePlannerModel,
    effectiveBuilderModel,
    activeTaskId: activeTask ? activeTask.id : null,
    activeTask,
    nextQueuedTask: queuedItems.find((it) => !it.isBlocked) || queuedItems[0] || null,
    workflowPath: q.workflowPath || QUEUE_WORKFLOW_REL_PATH,
    updatedAt: q.updatedAt || null,
    counts: {
      total: totalCount,
      running: activeTask ? 1 : 0,
      queued: queuedItems.length,
      done: doneCount,
      failed: failedItems.length,
      progressPct
    },
    items
  };
}

function resolveConfinedGeneratedPath(workspaceRoot, relPath) {
  const rawRoot = String(workspaceRoot ?? "").trim();
  if (!rawRoot || rawRoot.includes("\0")) {
    throw new Error("Workspace root must be a valid non-empty path.");
  }
  const rootResolved = resolve(rawRoot);
  if (!existsSync(rootResolved) || !statSync(rootResolved).isDirectory()) {
    throw new Error("Workspace root must refer to an existing directory.");
  }
  const cleanRel = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleanRel || cleanRel.includes("\0")) {
    throw new Error("Generated workflow path must stay within the workspace root.");
  }
  const targetFull = resolve(rootResolved, cleanRel);
  const relCheck = relative(rootResolved, targetFull).replace(/\\/g, "/");
  if (!relCheck || relCheck === ".." || relCheck.startsWith("../") || isAbsolute(relCheck)) {
    throw new Error("Generated workflow path must stay within the workspace root.");
  }
  const targetDir = dirname(targetFull);
  if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true });
  const rootReal = realpathSync(rootResolved);
  const dirReal = realpathSync(targetDir);
  const dirRel = relative(rootReal, dirReal).replace(/\\/g, "/");
  if (dirRel === ".." || dirRel.startsWith("../") || isAbsolute(dirRel)) {
    throw new Error("Generated workflow directory escapes the workspace root.");
  }
  if (existsSync(targetFull)) {
    const lst = lstatSync(targetFull);
    if (lst.isSymbolicLink()) {
      throw new Error("Generated workflow target must not be a symlink.");
    }
    const targetReal = realpathSync(targetFull);
    const targetRealRel = relative(rootReal, targetReal).replace(/\\/g, "/");
    if (!targetRealRel || targetRealRel === ".." || targetRealRel.startsWith("../") || isAbsolute(targetRealRel)) {
      throw new Error("Generated workflow path must stay within the workspace root.");
    }
  }
  return {
    relPath: relCheck,
    fullPath: targetFull
  };
}

export function generateQueueWorkflowFiles(workspaceRoot, queueView) {
  const updaterTarget = resolveConfinedGeneratedPath(workspaceRoot, QUEUE_UPDATER_REL_PATH);
  const workflowTarget = resolveConfinedGeneratedPath(workspaceRoot, QUEUE_WORKFLOW_REL_PATH);

  const updaterRelPath = updaterTarget.relPath;
  const updaterFullPath = updaterTarget.fullPath;

  // NOTE: the generated updater must stay dependency-free inside the target
  // workspace, so its normPrompt() below intentionally mirrors
  // normalizeComparablePrompt(); keep the two in sync when the prompt grammar
  // (EXECUTION_POLICY_RE / ROUTE_HINT_RE) changes.
  const updaterCode = [
    `import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";`,
    `import { join } from "node:path";`,
    ``,
    `function normPrompt(text) {`,
    `  let str = String(text || "").trim();`,
    `  const hasQuote = str.endsWith('"');`,
    `  if (hasQuote) str = str.slice(0, -1);`,
    `  str = str`,
    `    .replace(/^\\/bmad-build-auto\\b/i, "/bmad-build")`,
    `    .replace(/\\s*\\[Execution Policy:[^\\]]*\\]/gi, "")`,
    `    .replace(/\\s*\\(route:\\s*(?:oneshot|full),\\s*review:\\s*(?:none|quick|thorough)[^)]*\\)/gi, "")`,
    `    .replace(/\\s*Halt after planning\\.?/gi, "")`,
    `    .replace(/\\s+/g, " ")`,
    `    .trim();`,
    `  return (hasQuote ? (str + '"') : str).toLowerCase();`,
    `}`,
    ``,
    `const [, , action, taskId, overrideKey = "", summaryText = ""] = process.argv;`,
    `const stateFile = join(process.cwd(), ".zcode", "bmad-companion", "state.json");`,
    `if (existsSync(stateFile)) {`,
    `  const state = JSON.parse(readFileSync(stateFile, "utf8"));`,
    `  const q = state.taskQueue || { items: [] };`,
    `  const items = Array.isArray(q.items) ? q.items : [];`,
    `  const now = new Date().toISOString();`,
    `  const target = items.find((it) => it.id === taskId);`,
    `  const recordDone = (it) => {`,
    `    const p = normPrompt(it.prompt || it.effectivePrompt || "");`,
    `    const t = String(it.title || "").trim().toLowerCase();`,
    `    if (!p && !t) return;`,
    `    state.completedRecommendations = (Array.isArray(state.completedRecommendations) ? state.completedRecommendations : []).concat([{ title: t, prompt: p, completedAt: now }]).slice(-50);`,
    `  };`,
    `  if (action === "start" && target) {`,
    `    items.forEach((it) => { if (it.status === "running") it.status = "queued"; });`,
    `    target.status = "running";`,
    `    target.startedAt = now;`,
    `    q.activeTaskId = target.id;`,
    `    q.status = "running";`,
    `    if (overrideKey) {`,
    `      state.storyOverrides = state.storyOverrides || {};`,
    `      state.storyOverrides[overrideKey] = { status: "in-progress", reason: "Active in BMAD Companion Queue (" + target.title + ")", updatedAt: now };`,
    `    }`,
    `  } else if ((action === "done" || action === "fail") && target) {`,
    `    target.status = action === "done" ? "done" : "failed";`,
    `    target.completedAt = now;`,
    `    if (summaryText) target.resultSummary = summaryText;`,
    `    const isPlanStep = target.taskPhase === "plan";`,
    `    if (action === "done" && !isPlanStep) recordDone(target);`,
    `    if (action === "done" && overrideKey) {`,
    `      state.storyOverrides = state.storyOverrides || {};`,
    `      state.storyOverrides[overrideKey] = {`,
    `        status: isPlanStep ? "in-progress" : "done",`,
    `        reason: isPlanStep ? (summaryText || ("Plan ready via BMAD Queue (" + target.title + ")")) : (summaryText || ("Completed via BMAD Queue (" + target.title + ")")),`,
    `        updatedAt: now`,
    `      };`,
    `    }`,
    `    if (action === "done" && !isPlanStep && state.agentAdvisorOverride && Array.isArray(state.agentAdvisorOverride.recommendations)) {`,
    `      const targetPrompt = normPrompt(target.prompt || target.effectivePrompt || "");`,
    `      const targetTitle = String(target.title || "").trim().toLowerCase();`,
    `      state.agentAdvisorOverride.recommendations = state.agentAdvisorOverride.recommendations.filter((r) => {`,
    `        const rp = normPrompt(r?.fullCommand || r?.prompt || "");`,
    `        const rt = String(r?.title || "").trim().toLowerCase();`,
    `        if (targetPrompt && rp && rp === targetPrompt) return false;`,
    `        if (targetTitle && rt && rt === targetTitle) return false;`,
    `        return true;`,
    `      });`,
    `    }`,
    `    q.activeTaskId = null;`,
    `    if (items.some((it) => it.status === "queued")) {`,
    `      if (action === "fail") q.status = "paused";`,
    `      else if (q.status !== "paused") q.status = "running";`,
    `    } else {`,
    `      q.status = "completed";`,
    `      state.lastWorkflowCompletedAt = now;`,
    `      state.agentAdvisorOverride = null;`,
    `    }`,
    `  } else if (action === "finish") {`,
    `    items.forEach((it) => { if (it.status === "running") { it.status = "done"; if (it.taskPhase !== "plan") recordDone(it); } });`,
    `    q.activeTaskId = null;`,
    `    if (items.some((it) => it.status === "queued")) {`,
    `      q.status = "paused";`,
    `    } else if (items.length > 0) {`,
    `      q.status = "completed";`,
    `    } else {`,
    `      q.status = "idle";`,
    `    }`,
    `    state.lastWorkflowCompletedAt = now;`,
    `    const overrideMs = Date.parse(state.agentAdvisorOverride?.updatedAt || "");`,
    `    if (state.agentAdvisorOverride && (!Number.isFinite(overrideMs) || overrideMs <= Date.parse(now))) {`,
    `      state.agentAdvisorOverride = null;`,
    `    }`,
    `    if (items.length > 0) {`,
    `      const doneCount = items.filter((it) => it.status === "done").length;`,
    `      const failedCount = items.filter((it) => it.status === "failed").length;`,
    `      state.lastAssistantMessage = "BMAD Companion workflow finished: " + doneCount + " done" + (failedCount > 0 ? ", " + failedCount + " failed" : "") + " out of " + items.length + " queued task(s).";`,
    `      state.lastTurnAnalyzedAt = now;`,
    `    }`,
    `  }`,
    `  q.updatedAt = now;`,
    `  state.taskQueue = q;`,
    `  state.updatedAt = now;`,
    `  const json = JSON.stringify(state, null, 2);`,
    `  const tmpFile = stateFile + ".tmp." + process.pid + "." + Date.now();`,
    `  try {`,
    `    writeFileSync(tmpFile, json, "utf8");`,
    `    renameSync(tmpFile, stateFile);`,
    `  } catch {`,
    `    try { unlinkSync(tmpFile); } catch {}`,
    `    writeFileSync(stateFile, json, "utf8");`,
    `  }`,
    `}`
  ].join("\n");

  writeFileSync(updaterFullPath, updaterCode, "utf8");

  const executionMode = normalizeExecutionMode(queueView?.executionMode);
  const defaultReviewMode = normalizeReviewMode(queueView?.defaultReviewMode);
  const rawItems = Array.isArray(queueView?.items) ? queueView.items : [];
  const normalizedItems = rawItems.map((it, idx) => {
    const revMode = normalizeReviewMode(it?.reviewMode, defaultReviewMode);
    const model = String(it?.model || it?.recommendedModel || "").trim();
    const modelShort = String(it?.modelShort || (model ? model.split("/").pop() : "default")).trim();
    const prompt = extractTaskPromptText(it);
    const effectivePrompt = String(
      it?.effectivePrompt || buildEffectiveTaskPrompt({ ...it, prompt, reviewMode: revMode }, defaultReviewMode)
    ).trim();
    return {
      ...it,
      id: String(it?.id || defaultQueueTaskId(idx)),
      title: String(it?.title || `Task ${idx + 1}`),
      model,
      modelShort,
      reviewMode: revMode,
      prompt,
      effectivePrompt
    };
  });

  const runnableItems = normalizedItems.filter((it) => it.status !== "done" && it.status !== "skipped");
  const targetItems = runnableItems.length > 0 ? runnableItems : normalizedItems;

  // Build unique model declarations using compile-time string literals
  const uniqueModels = [...new Set(targetItems.map((it) => it.model).filter(Boolean))];
  const modelVarByModelId = new Map();
  const modelDecls = uniqueModels.map((mId, idx) => {
    const varName = `model_${idx + 1}`;
    modelVarByModelId.set(mId, varName);
    return `const ${varName} = model(${JSON.stringify(mId)});`;
  });

  const taskBlocks = targetItems.map((it, idx) => {
    const stepNum = idx + 1;
    const modelVar = modelVarByModelId.get(it.model);
    const taskPhase = normalizeTaskPhase(it.taskPhase);
    const isPlanTask = taskPhase === "plan";
    const phaseTag = taskPhase ? `${taskPhase}-` : "";
    const phaseLabel = `Task ${stepNum}: ${String(it.title).replace(/["\\]/g, "").slice(0, 68)}`;
    const agentName = `Task ${stepNum} (${phaseTag}${String(it.storyId || it.id).replace(/["\\]/g, "")})`;
    const reviewPolicyDesc = REVIEW_POLICY_DESC_BY_REVIEW_MODE[it.reviewMode];

    const askInstruction = isPlanTask
      ? [
          `Execute BMAD Queue Planning Task #${stepNum}: ${it.title}`,
          `Command / Intent: ${it.effectivePrompt}`,
          `Planning Policy: Investigate the codebase, write or update the story's plan file with frontmatter status: ready-for-dev, verify it meets the Ready for Development standard, and HALT without implementing code or marking the ticket done.`,
          `Return a concise structured outcome confirming the plan file path and ready-for-dev status.`
        ].join("\n")
      : [
          `Execute BMAD Queue Task #${stepNum}: ${it.title}`,
          `Command / Intent: ${it.effectivePrompt}`,
          it.verifyCommand ? `Verification Gate: ${it.verifyCommand}` : `Verification Gate: Run the repository's syntax and test verification commands.`,
          `Execution Policy: ${reviewPolicyDesc}`,
          `Tracker Sync (Required): After verification passes, update the repository's BMAD tracker (for BMAD v7, create or update \`plan-<ticketId>-*.md\` with \`status: done\` in the epic's \`tickets/\` folder or run \`tickets.py mark\`; for BMAD v6, set the story to \`done\` in \`sprint-status.yaml\`) so progress persists across sessions.`,
          `Return a concise structured outcome confirming what files changed and which verification command passed.`
        ].join("\n");

    const agentSystem = isPlanTask
      ? "You are a BMAD planning architect running an isolated planning step from the BMAD Companion Queue. Investigate the codebase, produce a complete ready-for-dev plan, and stop before implementing code."
      : "You are a BMAD execution specialist running an isolated task from the BMAD Companion Queue. Implement the requested story or workflow task cleanly, run its verification commands, and report truthful evidence.";

    return [
      `// --- Queued Task ${stepNum}: ${it.title} ---`,
      `phase(${JSON.stringify(phaseLabel)});`,
      `log(${JSON.stringify(`Starting Task ${stepNum}/${targetItems.length}: ${it.title} [${it.model}] (review: ${it.reviewMode})`)});`,
      `await world.run("node", [${JSON.stringify(updaterRelPath)}, "start", ${JSON.stringify(it.id)}, ${JSON.stringify(it.overrideKey || "")}]);`,
      `report({ taskId: ${JSON.stringify(it.id)}, title: ${JSON.stringify(it.title)}, status: "running", model: ${JSON.stringify(it.modelShort)}, reviewMode: ${JSON.stringify(it.reviewMode)}, summary: "Running in isolated subagent session..." }, "queue");`,
      `const outcome_${stepNum} = await agent(${JSON.stringify(agentName)}, {`,
      modelVar ? `  model: ${modelVar},` : ``,
      `  system: ${JSON.stringify(agentSystem)}`,
      `}).ask<TaskOutcome>(${JSON.stringify(askInstruction)});`,
      `await world.run("node", [${JSON.stringify(updaterRelPath)}, outcome_${stepNum}.passed ? "done" : "fail", ${JSON.stringify(it.id)}, ${JSON.stringify(it.overrideKey || "")}, outcome_${stepNum}.summary]);`,
      `report({ taskId: ${JSON.stringify(it.id)}, title: ${JSON.stringify(it.title)}, status: outcome_${stepNum}.passed ? "done" : "failed", model: ${JSON.stringify(it.modelShort)}, reviewMode: ${JSON.stringify(it.reviewMode)}, summary: outcome_${stepNum}.summary }, "queue");`,
      `verifiedCommands.push(outcome_${stepNum}.verificationCommand);`,
      `if (!outcome_${stepNum}.passed) {`,
      `  findings.push({`,
      `    where: outcome_${stepNum}.primaryFile || ${JSON.stringify(it.epicSlug || "workspace")},`,
      `    what: ${JSON.stringify(`Task ${stepNum} (${it.title}) reported a verification failure: `)} + outcome_${stepNum}.summary,`,
      `    evidence: outcome_${stepNum}.verificationCommand,`,
      `    status: "verified",`,
      `    severity: "high"`,
      `  });`,
      `}`,
      `summaryLines.push(${JSON.stringify(`- **${it.title}** (\`${it.model}\`, review: \`${it.reviewMode}\`): `)} + (outcome_${stepNum}.passed ? "PASSED — " : "FAILED — ") + outcome_${stepNum}.summary);`
    ]
      .filter(Boolean)
      .join("\n");
  });

  const workflowRelPath = workflowTarget.relPath;
  const workflowFullPath = workflowTarget.fullPath;

  const workflowScript = [
    `interface TaskOutcome {`,
    `  /** True if implementation and deterministic verification succeeded. */`,
    `  passed: boolean;`,
    `  /** Primary file or artifact path created or updated. */`,
    `  primaryFile: string;`,
    `  /** Exact verification command executed and its exit result. */`,
    `  verificationCommand: string;`,
    `  /** One-sentence summary of what was delivered and verified. */`,
    `  summary: string;`,
    `}`,
    `interface Finding {`,
    `  /** Workspace-relative path, with a line when it applies: "src/a.ts:42". */`,
    `  where: string;`,
    `  /** One sentence: what is wrong, or what was found. */`,
    `  what: string;`,
    `  /** What showed it: the lines read, or the command and the output that proved it. */`,
    `  evidence: string;`,
    `  /** "verified" when an independent subagent or a deterministic check confirmed it; "unconfirmed" when confirmation failed or was not attempted. */`,
    `  status: "verified" | "unconfirmed";`,
    `  /** How much it matters. Reserve "high" for data loss, a crash, or a wrong result. */`,
    `  severity: "low" | "medium" | "high";`,
    `}`,
    `interface WorkflowReport {`,
    `  /** Two or three sentences answering what the user asked for. */`,
    `  conclusion: string;`,
    `  findings: Finding[];`,
    `  /** What the run checked and how: the commands it ran, the files it covered. */`,
    `  verified: string[];`,
    `  /** What the run did not look at or could not check, and why. */`,
    `  notCovered: string[];`,
    `}`,
    ``,
    `artifact.board("queue", {`,
    `  title: "BMAD Companion Task Queue",`,
    `  key: "taskId",`,
    `  status: "status",`,
    `  columns: ["queued", "running", "done", "failed"],`,
    `  cardTitle: "title",`,
    `  detail: [`,
    `    { field: "model", label: "Model" },`,
    `    { field: "reviewMode", label: "Review" },`,
    `    { field: "summary", label: "Outcome" }`,
    `  ]`,
    `});`,
    ``,
    ...modelDecls,
    ``,
    `const findings: Finding[] = [];`,
    `const verifiedCommands: string[] = [];`,
    `const summaryLines: string[] = ["# BMAD Companion Queue Execution Report", ""];`,
    ``,
    ...targetItems.map((it) =>
      `report({ taskId: ${JSON.stringify(it.id)}, title: ${JSON.stringify(it.title)}, status: "queued", model: ${JSON.stringify(it.modelShort)}, reviewMode: ${JSON.stringify(it.reviewMode)}, summary: "Waiting in queue" }, "queue");`
    ),
    ``,
    ...taskBlocks,
    ``,
    `phase("Publish BMAD queue report and synchronize companion");`,
    `await world.run("node", [${JSON.stringify(updaterRelPath)}, "finish"]);`,
    `await artifact.markdown("report", summaryLines.join("\\n"), {`,
    `  title: "BMAD Queue Execution Summary",`,
    `  description: ${JSON.stringify(`Executed ${targetItems.length} queued BMAD task(s) with per-task models and live companion updates.`)},`,
    `  primary: true`,
    `});`,
    ``,
    `const finalReport: WorkflowReport = {`,
    `  conclusion: ${JSON.stringify(`Completed ${targetItems.length} queued BMAD task(s) and updated BMAD Companion state after every task.`)},`,
    `  findings,`,
    `  verified: verifiedCommands,`,
    `  notCovered: ["Multi-lens human review lenses when reviewMode=none was selected for token efficiency"]`,
    `};`,
    `return finalReport;`
  ].join("\n");

  writeFileSync(workflowFullPath, workflowScript, "utf8");

  const workflowLaunchPrompt = `/workflow "Run the generated BMAD Companion task queue workflow at ${workflowRelPath} using CreateWorkflow({ name: 'BMAD Companion Task Queue (${targetItems.length} tasks)', path: '${workflowRelPath}' }) so each queued task runs with its selected model and updates @bmad-companion state live at the start and end of each task."`;

  const firstTask = targetItems[0];
  const separateSessionsPrompt = firstTask
    ? [
        `Execute the @bmad-companion Task Queue (${targetItems.length} tasks) across separate ZCode sessions. Start only the first task now; each finished task session starts the next one automatically through the bmad-companion Stop hook.`,
        buildTaskSessionLaunchInstructions(firstTask)
      ].join("\n")
    : "";

  return {
    executionMode,
    workflowRelPath,
    workflowFullPath,
    updaterRelPath,
    updaterFullPath,
    tasksCount: targetItems.length,
    workflowLaunchPrompt,
    separateSessionsPrompt,
    executionPrompt: executionMode === "separate-sessions" ? separateSessionsPrompt : workflowLaunchPrompt
  };
}

function isSafeStoryOverrideKey(overrideKey) {
  return (
    typeof overrideKey === "string" &&
    STORY_OVERRIDE_KEY_RE.test(overrideKey) &&
    !overrideKey.startsWith("__proto__#") &&
    !overrideKey.startsWith("constructor#") &&
    !overrideKey.startsWith("prototype#")
  );
}

function stripPhaseTitlePrefix(title) {
  return String(title || "").replace(/^(?:Plan|Build):\s*/i, "").trim();
}

function findMatchingQueueItemIndex(items, candidate) {
  const candPhase = normalizeTaskPhase(candidate?.taskPhase);
  return items.findIndex((it) => {
    const itPhase = normalizeTaskPhase(it?.taskPhase);
    if (candPhase !== itPhase) return false;
    if (candidate?.overrideKey && it.overrideKey === candidate.overrideKey) return true;
    if (candidate?.storyId && it.storyId === candidate.storyId) return true;
    if (candidate?.prompt && it.prompt === candidate.prompt) return true;
    return false;
  });
}

function pruneStaleOppositePhaseItems(items, { overrideKey, storyId, prompt, targetSplit }) {
  return items.filter((it) => {
    if (it.status !== "queued") return true;
    const itPhase = normalizeTaskPhase(it.taskPhase);
    const sameWork = Boolean(
      (overrideKey && it.overrideKey === overrideKey) ||
      (storyId && it.storyId === storyId) ||
      (prompt && it.prompt === prompt)
    );
    if (!sameWork) return true;
    if (targetSplit && !itPhase) return false;
    if (!targetSplit && itPhase) return false;
    return true;
  });
}

function upsertQueueItem(items, entry, { overwriteAll = false } = {}) {
  const existingIdx = findMatchingQueueItemIndex(items, entry);
  if (existingIdx >= 0) {
    const prev = items[existingIdx];
    if (overwriteAll) {
      items[existingIdx] = { ...prev, ...entry };
    } else {
      const wasDone = prev.status === "done";
      items[existingIdx] = {
        ...prev,
        model: entry.model,
        reviewMode: entry.reviewMode,
        prompt: entry.prompt || prev.prompt,
        ...(entry.taskPhase ? { taskPhase: entry.taskPhase } : {}),
        status: wasDone ? "queued" : prev.status,
        ...(wasDone ? { forceQueued: true } : {})
      };
    }
  } else {
    items.push(entry);
  }
}

export function manageBmadTaskQueue(workspaceRoot, options = {}) {
  const rawAction = options?.action;
  const action =
    rawAction === undefined || rawAction === null || String(rawAction).trim() === ""
      ? "get"
      : String(rawAction).trim();
  if (!VALID_QUEUE_ACTIONS.includes(action)) {
    throw new Error(`Invalid queue action '${action}'. Expected one of: ${VALID_QUEUE_ACTIONS.join(", ")}.`);
  }

  const scan = scanBmadWorkspace(workspaceRoot);
  const persisted = loadPersistedState(workspaceRoot);
  const currentView = buildTaskQueueView(persisted.taskQueue, scan.epics.flatMap((e) => e.stories), scan.availableModels);

  let items = [...currentView.items];
  let status = currentView.status;
  let executionMode =
    VALID_EXECUTION_MODES.includes(options.executionMode) && EXECUTION_MODE_ACTIONS.includes(action)
      ? options.executionMode
      : currentView.executionMode;
  let defaultReviewMode = currentView.defaultReviewMode;
  let splitPlanBuild = currentView.splitPlanBuild;
  let plannerModel = currentView.plannerModel;
  let builderModel = currentView.builderModel;
  let activeTaskId = currentView.activeTaskId;
  const storyOverrides = { ...(persisted.storyOverrides || {}) };
  let advisorOverrideUpdate;
  let workflowCompletedAt;
  let completedRecommendationsUpdate;

  const defaultModelId = resolveDefaultModelId(scan.availableModels);
  const effectiveSplitModels = resolveQueueSplitModels(
    {
      plannerModel: options.plannerModel !== undefined ? (String(options.plannerModel || "").trim() || null) : plannerModel,
      builderModel: options.builderModel !== undefined ? (String(options.builderModel || "").trim() || null) : builderModel
    },
    scan.availableModels
  );

  switch (action) {
  case "add": {
    const splitActive = typeof options.splitPlanBuild === "boolean" ? options.splitPlanBuild : splitPlanBuild;
    const incoming = Array.isArray(options.items)
      ? options.items
      : options.item
        ? [options.item]
        : (options.prompt || options.title)
          ? [options]
          : [];
    for (const raw of incoming) {
      if (!raw) continue;
      const prompt = extractTaskPromptText(raw);
      const rawTitle = String(raw.title || prompt.slice(0, 60) || "BMAD Task").trim();
      const skill = raw.skill || "/bmad-build-auto";
      const explicitPhase = normalizeTaskPhase(raw.taskPhase);
      const revMode = normalizeReviewMode(raw.reviewMode, defaultReviewMode);
      const canSplit = splitActive && !explicitPhase && isBuildQueueCandidate(prompt, skill);

      if (canSplit) {
        const cleanTitle = stripPhaseTitlePrefix(rawTitle) || "BMAD Task";
        const baseId = raw.id || `qtask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const planPrompt = buildPlanStepPrompt(prompt);
        const buildPrompt = prompt;
        const planModel =
          String(raw.plannerModel || options.plannerModel || effectiveSplitModels.effectivePlannerModel).trim() ||
          effectiveSplitModels.effectivePlannerModel;
        const buildModel =
          String(
            raw.builderModel ||
              options.builderModel ||
              raw.model ||
              raw.recommendedModel ||
              effectiveSplitModels.effectiveBuilderModel
          ).trim() || effectiveSplitModels.effectiveBuilderModel;

        items = pruneStaleOppositePhaseItems(items, {
          overrideKey: raw.overrideKey || null,
          storyId: raw.storyId || null,
          prompt: buildPrompt,
          targetSplit: true
        });

        upsertQueueItem(items, {
          id: `${baseId}-plan`,
          title: `Plan: ${cleanTitle}`,
          skill: "/bmad-build-auto",
          prompt: planPrompt,
          model: planModel,
          reviewMode: "none",
          taskPhase: "plan",
          status: "queued",
          storyId: raw.storyId || null,
          overrideKey: raw.overrideKey || null,
          epicSlug: raw.epicSlug || null,
          verifyCommand: raw.verifyCommand || ""
        });
        upsertQueueItem(items, {
          id: `${baseId}-build`,
          title: `Build: ${cleanTitle}`,
          skill,
          prompt: buildPrompt,
          model: buildModel,
          reviewMode: revMode,
          taskPhase: "build",
          status: "queued",
          storyId: raw.storyId || null,
          overrideKey: raw.overrideKey || null,
          epicSlug: raw.epicSlug || null,
          verifyCommand: raw.verifyCommand || ""
        });
      } else {
        if (!explicitPhase) {
          items = pruneStaleOppositePhaseItems(items, {
            overrideKey: raw.overrideKey || null,
            storyId: raw.storyId || null,
            prompt,
            targetSplit: false
          });
        }
        const newItem = {
          id: raw.id || `qtask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: rawTitle,
          skill,
          prompt,
          model: raw.model || raw.recommendedModel || (explicitPhase === "plan" ? effectiveSplitModels.effectivePlannerModel : defaultModelId),
          reviewMode: explicitPhase === "plan" ? "none" : revMode,
          ...(explicitPhase ? { taskPhase: explicitPhase } : {}),
          status: "queued",
          storyId: raw.storyId || null,
          overrideKey: raw.overrideKey || null,
          epicSlug: raw.epicSlug || null,
          verifyCommand: raw.verifyCommand || ""
        };
        upsertQueueItem(items, newItem);
      }
    }
    if (status === "completed") status = "idle";
    break;
  }
  case "add-epic": {
    const splitActive = typeof options.splitPlanBuild === "boolean" ? options.splitPlanBuild : splitPlanBuild;
    const targetEpicSlug = String(options.epicSlug || "").trim();
    const epic = scan.epics.find((e) => e.slug === targetEpicSlug || e.id === targetEpicSlug || String(e.number) === targetEpicSlug);
    if (epic) {
      if (epic.refined === false && !options.ignoreRefineGate) {
        const inceptionSkill = scan.moduleCatalog?.isV7
          ? resolveInstalledCommand(scan.moduleCatalog, "bmad-agent-po", "bmad-facilitate", "bmad") || "/bmad-agent-po"
          : "/bmad-agent-po";
        const inceptionPrompt = `${inceptionSkill} "Run Epic Inception to refine ${epic.title} (${epic.slug}) into ready stories before coding"`;
        upsertQueueItem(
          items,
          {
            id: `qtask-${epic.slug}-inception`,
            title: `Epic Inception: ${epic.title}`,
            skill: inceptionSkill,
            prompt: inceptionPrompt,
            model: options.plannerModel || effectiveSplitModels.effectivePlannerModel,
            reviewMode: "none",
            status: "queued",
            epicSlug: epic.slug,
            verifyCommand: ""
          },
          { overwriteAll: true }
        );
        if (status === "completed") status = "idle";
        break;
      }
      const epicReviewMode = normalizeReviewMode(options.reviewMode, defaultReviewMode);
      const filteredStories = epic.stories.filter((s) => {
        if (s.smartStatus === "dropped") return false;
        if (s.smartStatus === "done" && !options.includeDone) return false;
        if (s.smartStatus === "built" && !options.includeBuilt && !options.includeDone) return false;
        return true;
      });
      const storiesToQueue = sortStoriesByDependencies(filteredStories);
      for (const st of storiesToQueue) {
        const storyIdSlug = String(st.id).replace(/\./g, "-");
        const baseTaskId = `qtask-${epic.slug}-${storyIdSlug}`;
        const buildPrompt = `/bmad-build-auto "Implement ticket ${st.id} (${st.title}) in ${epic.slug}: ${st.verify || st.description || "satisfy all acceptance criteria and tests"}"`;
        const forceDone = Boolean(options.includeDone && st.smartStatus === "done");
        const metaFields = {
          hitl: Boolean(st.hitl),
          isBlocked: Boolean(st.isBlocked),
          blockedBy: Array.isArray(st.waitingOn) ? st.waitingOn : [],
          reviewFindingsCount: st.reviewFindings?.openCount || 0
        };

        if (splitActive) {
          const planPrompt = `/bmad-build-auto "Plan ticket ${st.id} (${st.title}) in ${epic.slug}: ${st.verify || st.description || "investigate codebase and produce a ready-for-dev plan"}"`;
          const planModel =
            String(options.plannerModel || effectiveSplitModels.effectivePlannerModel).trim() ||
            effectiveSplitModels.effectivePlannerModel;
          const buildModel =
            String(
              options.builderModel ||
                options.model ||
                effectiveSplitModels.builderModel ||
                st.recommendedModel?.modelId ||
                effectiveSplitModels.effectiveBuilderModel
            ).trim() || effectiveSplitModels.effectiveBuilderModel;

          items = pruneStaleOppositePhaseItems(items, {
            overrideKey: st.overrideKey,
            storyId: st.id,
            prompt: buildPrompt,
            targetSplit: true
          });

          upsertQueueItem(
            items,
            {
              id: `${baseTaskId}-plan`,
              title: `Plan: Story ${st.id}: ${st.title}`,
              skill: "/bmad-build-auto",
              prompt: planPrompt,
              model: planModel,
              reviewMode: "none",
              taskPhase: "plan",
              status: "queued",
              storyId: st.id,
              overrideKey: st.overrideKey,
              epicSlug: epic.slug,
              ...metaFields,
              verifyCommand: st.verify || "",
              ...(forceDone ? { forceQueued: true } : {})
            },
            { overwriteAll: true }
          );
          upsertQueueItem(
            items,
            {
              id: `${baseTaskId}-build`,
              title: `Build: Story ${st.id}: ${st.title}`,
              skill: "/bmad-build-auto",
              prompt: buildPrompt,
              model: buildModel,
              reviewMode: epicReviewMode,
              taskPhase: "build",
              status: "queued",
              storyId: st.id,
              overrideKey: st.overrideKey,
              epicSlug: epic.slug,
              ...metaFields,
              verifyCommand: st.verify || "",
              ...(forceDone ? { forceQueued: true } : {})
            },
            { overwriteAll: true }
          );
        } else {
          items = pruneStaleOppositePhaseItems(items, {
            overrideKey: st.overrideKey,
            storyId: st.id,
            prompt: buildPrompt,
            targetSplit: false
          });
          upsertQueueItem(
            items,
            {
              id: baseTaskId,
              title: `Story ${st.id}: ${st.title}`,
              skill: "/bmad-build-auto",
              prompt: buildPrompt,
              model: options.model || st.recommendedModel?.modelId || defaultModelId,
              reviewMode: epicReviewMode,
              status: "queued",
              storyId: st.id,
              overrideKey: st.overrideKey,
              epicSlug: epic.slug,
              ...metaFields,
              verifyCommand: st.verify || "",
              ...(forceDone ? { forceQueued: true } : {})
            },
            { overwriteAll: true }
          );
        }
      }
      if (status === "completed") status = "idle";
    }
    break;
  }
  case "update-item": {
    const targetId = String(options.taskId || "");
    const nextStatus = VALID_TASK_STATUSES.includes(options.status) ? options.status : null;
    const nextReviewMode = VALID_REVIEW_MODES.includes(options.reviewMode) ? options.reviewMode : null;
    items = items.map((it) => {
      if (it.id !== targetId) return it;
      const resettingToQueued = nextStatus === "queued" && (it.status === "failed" || it.status === "done");
      if (it.id === activeTaskId && nextStatus && nextStatus !== "running") {
        activeTaskId = null;
      }
      return {
        ...it,
        ...(options.model ? { model: options.model } : {}),
        ...(nextReviewMode ? { reviewMode: nextReviewMode } : {}),
        ...(options.prompt ? { prompt: options.prompt } : {}),
        ...(options.title ? { title: String(options.title).trim() } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(nextStatus === "queued" ? { forceQueued: true } : {}),
        ...(resettingToQueued ? { startedAt: null, completedAt: null, resultSummary: null, sessionId: null } : {})
      };
    });
    if (nextStatus === "queued" && (status === "completed" || status === "paused")) {
      status = "idle";
    }
    break;
  }
  case "retry-failed": {
    const targetId = options.taskId ? String(options.taskId).trim() : "";
    let resetCount = 0;
    items = items.map((it) => {
      const shouldReset = targetId ? it.id === targetId && it.status !== "running" : it.status === "failed";
      if (!shouldReset) return it;
      resetCount++;
      return {
        ...it,
        status: "queued",
        startedAt: null,
        completedAt: null,
        resultSummary: null,
        sessionId: null
      };
    });
    if (resetCount > 0 && (status === "completed" || status === "paused")) {
      status = "idle";
    }
    break;
  }
  case "set-review-mode": {
    if (VALID_REVIEW_MODES.includes(options.reviewMode)) {
      defaultReviewMode = options.reviewMode;
      if (options.applyToAll !== false) {
        items = items.map((it) =>
          it.status === "done" || it.taskPhase === "plan" ? it : { ...it, reviewMode: defaultReviewMode }
        );
      }
    }
    break;
  }
  case "set-execution-mode": {
    if (VALID_EXECUTION_MODES.includes(options.executionMode)) {
      executionMode = options.executionMode;
    }
    break;
  }
  case "set-split-config": {
    if (typeof options.splitPlanBuild === "boolean") {
      splitPlanBuild = options.splitPlanBuild;
    }
    const plannerProvided = options.plannerModel !== undefined;
    const builderProvided = options.builderModel !== undefined;
    if (plannerProvided) {
      plannerModel = String(options.plannerModel || "").trim() || null;
    }
    if (builderProvided) {
      builderModel = String(options.builderModel || "").trim() || null;
    }
    if (options.applyToExisting !== false && (plannerProvided || builderProvided)) {
      const nextModels = resolveQueueSplitModels({ plannerModel, builderModel }, scan.availableModels);
      items = items.map((it) => {
        if (it.status !== "queued") return it;
        if (plannerProvided && it.taskPhase === "plan") {
          return { ...it, model: nextModels.effectivePlannerModel };
        }
        if (builderProvided && it.taskPhase === "build") {
          return { ...it, model: nextModels.effectiveBuilderModel };
        }
        return it;
      });
    }
    break;
  }
  case "reorder": {
    const targetId = String(options.taskId || "");
    const dir = options.direction; // "up" | "down"
    const idx = items.findIndex((it) => it.id === targetId);
    if (idx >= 0) {
      const swapIdx = dir === "up" ? idx - 1 : dir === "down" ? idx + 1 : -1;
      if (swapIdx >= 0 && swapIdx < items.length) {
        const copy = [...items];
        const tmp = copy[idx];
        copy[idx] = copy[swapIdx];
        copy[swapIdx] = tmp;
        items = copy;
      }
    }
    break;
  }
  case "remove": {
    const targetId = String(options.taskId || "");
    items = items.filter((it) => it.id !== targetId);
    if (activeTaskId === targetId) {
      activeTaskId = null;
    }
    break;
  }
  case "clear": {
    if (options.onlyCompleted) {
      items = items.filter((it) => it.status !== "done");
    } else {
      items = [];
      activeTaskId = null;
      status = "idle";
    }
    break;
  }
  case "start-queue": {
    if (VALID_EXECUTION_MODES.includes(options.executionMode)) {
      executionMode = options.executionMode;
    }
    // Reset stale running items, then engage the queue without claiming a
    // task: an item becomes `running` only when start-task is called right
    // before its session is launched. Promoting an item here would fake an
    // active task that nothing is executing and wedge the resume paths.
    items = items.map((it) => (it.status === "running" ? { ...it, status: "queued" } : it));
    activeTaskId = null;
    const hasQueued = items.some((it) => it.status === "queued");
    if (hasQueued) status = "running";
    else if (items.length === 0) status = "idle";
    else if (items.every((it) => it.status === "done")) status = "completed";
    else status = "paused";
    break;
  }
  case "start-task": {
    const targetId = String(options.taskId || currentView.nextQueuedTask?.id || "");
    const now = new Date().toISOString();
    const sessionId = options.sessionId ? String(options.sessionId) : null;
    items = items.map((it) => {
      if (it.id === targetId) {
        activeTaskId = it.id;
        status = "running";
        if (isSafeStoryOverrideKey(it.overrideKey)) {
          storyOverrides[it.overrideKey] = {
            status: "in-progress",
            reason: `Currently active in BMAD Companion Task Queue (${it.title})`,
            updatedAt: now
          };
        }
        return { ...it, status: "running", startedAt: now, ...(sessionId ? { sessionId } : {}) };
      }
      if (it.status === "running") {
        return { ...it, status: "queued" };
      }
      return it;
    });
    break;
  }
  case "complete-task": {
    const targetId = String(options.taskId || activeTaskId || "");
    const outcomeStatus = options.failed ? "failed" : "done";
    const hasExplicitStoryStatus =
      options.storyStatus !== undefined &&
      options.storyStatus !== null &&
      String(options.storyStatus).trim() !== "";
    const requestedStoryStatus = hasExplicitStoryStatus ? String(options.storyStatus).trim() : null;
    if (requestedStoryStatus && !VALID_STORY_STATUSES.includes(requestedStoryStatus)) {
      throw new Error(
        `Invalid storyStatus '${requestedStoryStatus}'. Expected one of: ${VALID_STORY_STATUSES.join(", ")}.`
      );
    }
    const now = new Date().toISOString();
    const isV7Workspace =
      scan?.v7Context?.workspaceMode === "v7-configured" || scan?.v7Context?.workspaceMode === "v7-stale";
    let completedItem = null;
    items = items.map((it) => {
      if (it.id !== targetId) return it;
      completedItem = it;
      const isPlanStep = it.taskPhase === "plan";
      const isBuildStep = it.taskPhase === "build" || isBuildQueueCandidate(it.prompt, it.skill);
      const defaultCompletedStatus = isPlanStep
        ? "in-progress"
        : isV7Workspace && isBuildStep
          ? "built"
          : "done";
      if (isSafeStoryOverrideKey(it.overrideKey)) {
        if (outcomeStatus === "done") {
          storyOverrides[it.overrideKey] = {
            status: requestedStoryStatus || defaultCompletedStatus,
            reason:
              options.summary ||
              (isPlanStep
                ? `Plan ready for build via BMAD Companion Task Queue (${it.title})`
                : defaultCompletedStatus === "built"
                  ? `Built via BMAD Companion Task Queue (awaiting sign-off): ${it.title}`
                  : `Completed via BMAD Companion Task Queue (${it.title})`),
            updatedAt: now
          };
        } else {
          storyOverrides[it.overrideKey] = {
            status: requestedStoryStatus || "in-progress",
            reason: options.summary || `Failed verification in BMAD Companion Task Queue (${it.title})`,
            updatedAt: now
          };
        }
      }
      return {
        ...it,
        status: outcomeStatus,
        completedAt: now,
        resultSummary: options.summary || (outcomeStatus === "done" ? "Completed & verified" : "Failed verification")
      };
    });
    if (completedItem) {
      const hasQueued = items.some((it) => it.status === "queued");
      const isPlanStep = completedItem.taskPhase === "plan";
      if (outcomeStatus === "done" && !isPlanStep) {
        completedRecommendationsUpdate = appendCompletedRecommendations(
          persisted.completedRecommendations,
          [completedItem],
          now
        );
      }
      // Never promote the next task here: it becomes `running` only when its
      // session is launched via start-task. Keeping it `queued` makes the
      // ledger honest and lets the Stop-hook handoff or the panel resume it.
      activeTaskId = null;
      if (!hasQueued) {
        status = "completed";
        workflowCompletedAt = now;
        if (persisted.agentAdvisorOverride) {
          advisorOverrideUpdate = null;
        }
      } else {
        if (outcomeStatus === "failed") status = "paused";
        else if (status !== "paused") status = "running";
        if (
          outcomeStatus === "done" &&
          !isPlanStep &&
          persisted.agentAdvisorOverride &&
          Array.isArray(persisted.agentAdvisorOverride.recommendations)
        ) {
          const pruned = persisted.agentAdvisorOverride.recommendations.filter(
            (r) => !recommendationMatchesCompletedItem(r, completedItem)
          );
          if (pruned.length !== persisted.agentAdvisorOverride.recommendations.length) {
            advisorOverrideUpdate = {
              ...persisted.agentAdvisorOverride,
              recommendations: pruned
            };
          }
        }
      }
    }
    break;
  }
  case "pause-queue": {
    status = "paused";
    items = items.map((it) => (it.status === "running" ? { ...it, status: "queued" } : it));
    activeTaskId = null;
    break;
  }
  default:
    // "get" only reads the queue and "generate-workflow" only regenerates
    // artifacts; neither mutates queue items here (see the regeneration block below).
    break;
  }

  const allStories = scan.epics.flatMap((e) => e.stories);
  const updatedQueueView = buildTaskQueueView(
    {
      status,
      executionMode,
      defaultReviewMode,
      splitPlanBuild,
      plannerModel,
      builderModel,
      activeTaskId,
      workflowPath: QUEUE_WORKFLOW_REL_PATH,
      updatedAt: new Date().toISOString(),
      items
    },
    allStories,
    scan.availableModels
  );

  let generatedWorkflow = null;
  if (updatedQueueView.items.length > 0 && WORKFLOW_REGENERATION_ACTIONS.includes(action)) {
    generatedWorkflow = generateQueueWorkflowFiles(workspaceRoot, updatedQueueView);
  }

  savePersistedState(workspaceRoot, {
    ...(advisorOverrideUpdate !== undefined ? { agentAdvisorOverride: advisorOverrideUpdate } : {}),
    ...(workflowCompletedAt ? { lastWorkflowCompletedAt: workflowCompletedAt } : {}),
    ...(completedRecommendationsUpdate ? { completedRecommendations: completedRecommendationsUpdate } : {}),
    storyOverrides,
    taskQueue: {
      status: updatedQueueView.status,
      executionMode: updatedQueueView.executionMode,
      defaultReviewMode: updatedQueueView.defaultReviewMode,
      splitPlanBuild: updatedQueueView.splitPlanBuild,
      plannerModel: updatedQueueView.plannerModel,
      builderModel: updatedQueueView.builderModel,
      activeTaskId: updatedQueueView.activeTaskId,
      workflowPath: updatedQueueView.workflowPath,
      updatedAt: updatedQueueView.updatedAt,
      items: updatedQueueView.items
    }
  });

  const freshScan = scanBmadWorkspace(workspaceRoot);
  return {
    action,
    taskQueue: freshScan.taskQueue,
    generatedWorkflow,
    scan: freshScan
  };
}

export function runCommandAsync(command, args, { env = process.env, stdinText = null, timeoutMs = 8000 } = {}) {
  return new Promise((resolvePromise) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    const child = spawn(command, args, {
      env,
      windowsHide: true,
      stdio: [stdinText !== null ? "pipe" : "ignore", "pipe", "pipe"]
    });
    const destroyStreams = () => {
      try {
        child.stdin?.destroy();
      } catch {}
      try {
        child.stdout?.destroy();
      } catch {}
      try {
        child.stderr?.destroy();
      } catch {}
    };
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            if (settled) return;
            settled = true;
            destroyStreams();
            try {
              child.kill("SIGKILL");
            } catch {
              try {
                child.kill();
              } catch {}
            }
            const trimmedStderr = stderr.trim();
            resolvePromise({
              ok: false,
              code: null,
              timedOut: true,
              stdout,
              stderr: trimmedStderr ? `${trimmedStderr}\ntimeout` : "timeout"
            });
          }, timeoutMs)
        : null;

    child.stdin?.on("error", () => {});
    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      destroyStreams();
      resolvePromise({ ok: false, code: null, timedOut: false, stdout, stderr: err.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolvePromise({ ok: code === 0, code, timedOut: false, stdout, stderr });
    });
    if (stdinText !== null && child.stdin) {
      try {
        child.stdin.write(stdinText, "utf8");
        child.stdin.end();
      } catch {}
    }
  });
}

// Shared failure-detail extraction for command results (stderr -> timeout -> exit code).
function commandFailureDetail(res) {
  return (res.stderr || "").trim() || (res.timedOut ? "timeout" : `exit_${res.code}`);
}

// Single launch-result shape; `error` is included only when truthy.
function launchOutcome({ copied, openedDirectly = false, pasted = false, method, error = "" }) {
  const outcome = {
    copied: Boolean(copied),
    openedDirectly: Boolean(openedDirectly),
    pasted: Boolean(pasted),
    method
  };
  if (error) outcome.error = error;
  return outcome;
}

export async function openNewConversationWithPrompt(promptText, openDirectly = true, deps = {}) {
  const text = String(promptText || "");
  if (!text.trim()) {
    return launchOutcome({ copied: false, method: "none", error: "empty_prompt" });
  }

  const platform = deps.platform || process.platform;
  const runCmd = deps.runCommand || runCommandAsync;
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const baseEnv = deps.env || process.env;

  if (platform === "win32") {
    const psScript = [
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.Windows.Forms",
      "$raw = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:BMAD_PROMPT_B64))",
      "[System.Windows.Forms.Clipboard]::SetDataObject($raw, $true, 5, 50)",
      "[Console]::Out.WriteLine('BMAD_CLIPBOARD_OK')",
      "[Console]::Out.Flush()",
      "if ($env:BMAD_OPEN_DIRECTLY -eq '1') {",
      "  try {",
      "    Start-Sleep -Milliseconds 75",
      "    [System.Windows.Forms.SendKeys]::SendWait('^n')",
      "    Start-Sleep -Milliseconds 500",
      "    [System.Windows.Forms.SendKeys]::SendWait('^v')",
      "  } catch {",
      "    [Console]::Error.WriteLine($_.Exception.Message)",
      "    exit 2",
      "  }",
      "}"
    ].join("; ");

    const res = await runCmd(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-Command", psScript],
      {
        env: {
          ...baseEnv,
          BMAD_PROMPT_B64: Buffer.from(text, "utf8").toString("base64"),
          BMAD_OPEN_DIRECTLY: openDirectly ? "1" : "0"
        },
        timeoutMs: 8000
      }
    );
    if (res.ok) {
      return launchOutcome({
        copied: true,
        openedDirectly: openDirectly,
        pasted: openDirectly,
        method: openDirectly ? "win32-sendkeys-ctrl-n-v" : "win32-clipboard"
      });
    }
    const copiedOk = typeof res.stdout === "string" && res.stdout.includes("BMAD_CLIPBOARD_OK");
    const errDetail = commandFailureDetail(res);
    if (copiedOk) {
      return launchOutcome({ copied: true, method: "win32-clipboard-only", error: errDetail });
    }
    return launchOutcome({ copied: false, method: "win32-failed", error: errDetail });
  }

  if (platform === "darwin") {
    const copyRes = await runCmd("pbcopy", [], { stdinText: text, timeoutMs: 3000 });
    if (!copyRes.ok) {
      return launchOutcome({
        copied: false,
        method: "darwin-pbcopy-failed",
        error: commandFailureDetail(copyRes)
      });
    }
    if (!openDirectly) {
      return launchOutcome({ copied: true, method: "darwin-clipboard" });
    }
    const osaRes = await runCmd(
      "osascript",
      [
        "-e", 'tell application "System Events" to keystroke "n" using command down',
        "-e", "delay 0.5",
        "-e", 'tell application "System Events" to keystroke "v" using command down'
      ],
      { timeoutMs: 6000 }
    );
    return launchOutcome({
      copied: true,
      openedDirectly: osaRes.ok,
      pasted: osaRes.ok,
      method: osaRes.ok ? "darwin-osascript-cmd-n-v" : "darwin-clipboard-only",
      error: osaRes.ok ? "" : commandFailureDetail(osaRes)
    });
  }

  // Linux best-effort clipboard + xdotool
  let copied = false;
  let lastClipError = "";
  for (const [cmd, args] of [
    ["wl-copy", []],
    ["xclip", ["-selection", "clipboard"]],
    ["xsel", ["--clipboard", "--input"]]
  ]) {
    const r = await runCmd(cmd, args, { stdinText: text, timeoutMs: 2500 });
    if (r.ok) {
      copied = true;
      break;
    }
    lastClipError = commandFailureDetail(r);
  }
  if (!copied) {
    return launchOutcome({ copied: false, method: "linux-unsupported", error: lastClipError });
  }
  if (!openDirectly) {
    return launchOutcome({ copied: true, method: "linux-clipboard" });
  }
  const nRes = await runCmd("xdotool", ["key", "--clearmodifiers", "ctrl+n"], { timeoutMs: 2500 });
  if (!nRes.ok) {
    return launchOutcome({
      copied: true,
      method: "linux-clipboard-only",
      error: commandFailureDetail(nRes)
    });
  }
  await sleep(500);
  const vRes = await runCmd("xdotool", ["key", "--clearmodifiers", "ctrl+v"], { timeoutMs: 2500 });
  return launchOutcome({
    copied: true,
    openedDirectly: true,
    pasted: vRes.ok,
    method: vRes.ok ? "linux-xdotool-ctrl-n-v" : "linux-xdotool-ctrl-n-only",
    error: vRes.ok ? "" : commandFailureDetail(vRes)
  });
}

export async function prepareNewSession(workspaceRoot, args = {}, deps = {}) {
  const openDirectly = args.openDirectly !== false;
  const launchRecord = {
    prompt: String(args.prompt || ""),
    model: String(args.model || ""),
    skill: String(args.skill || ""),
    title: String(args.title || ""),
    requestedAt: new Date().toISOString()
  };
  savePersistedState(workspaceRoot, {
    lastLaunchedSession: launchRecord
  });
  const launchStatus = await openNewConversationWithPrompt(launchRecord.prompt, openDirectly, deps);
  return {
    ...launchRecord,
    ...launchStatus
  };
}

