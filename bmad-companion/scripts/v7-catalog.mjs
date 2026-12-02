// BMAD v7 installed-skill catalog (pure Node, zero dependencies).
// Mirrors the BMAD scanner in _bmad/scripts/bmod_utils.py (roots, first-root-wins,
// [bmod] module records, [skill] manifests) so the companion only ever names
// skills that are actually installed. Imported and re-exported by bmad-engine.mjs.

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const MANIFEST_MAX_BYTES = 30 * 1024;

export const V7_PROJECT_SKILL_ROOTS = [
  ".zcode/skills",
  ".agents/skills",
  ".claude/skills",
  ".agent/skills",
  ".cline/skills",
  ".codex/skills",
  ".cursor/skills",
  ".windsurf/skills",
  ".bob/skills",
  ".adal/skills",
  "skills"
];
export const V7_HOME_SKILL_ROOTS = V7_PROJECT_SKILL_ROOTS.filter((r) => r !== "skills");

// ---------------------------------------------------------------------------
// TOML document parser (never throws)
// ---------------------------------------------------------------------------

class TomlError extends Error {}

const ESCAPES = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };

function parseTomlText(input) {
  const s = String(input ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let i = 0;
  const root = {};

  const fail = (msg) => {
    throw new TomlError(`${msg} at offset ${i}`);
  };
  const skipSpace = () => {
    while (i < s.length && (s[i] === " " || s[i] === "\t")) i++;
  };
  const skipComment = () => {
    if (s[i] === "#") while (i < s.length && s[i] !== "\n") i++;
  };
  const skipAll = () => {
    for (;;) {
      skipSpace();
      if (s[i] === "#") skipComment();
      else if (s[i] === "\n") i++;
      else break;
    }
  };

  function parseBasicString(multi) {
    let out = "";
    for (;;) {
      if (i >= s.length) fail("unterminated string");
      const ch = s[i];
      if (multi) {
        if (s.startsWith('"""', i)) {
          i += 3;
          while (s[i] === '"' && out.length >= 0 && s.startsWith('"', i) && !s.startsWith('"""', i)) {
            out += '"';
            i++;
          }
          return out;
        }
      } else if (ch === '"') {
        i++;
        return out;
      } else if (ch === "\n") fail("newline in string");
      if (ch === "\\") {
        i++;
        const e = s[i];
        if (e === "u" || e === "U") {
          const n = e === "u" ? 4 : 8;
          const cp = parseInt(s.slice(i + 1, i + 1 + n), 16);
          if (Number.isNaN(cp)) fail("bad unicode escape");
          out += String.fromCodePoint(cp);
          i += n + 1;
        } else if (ESCAPES[e] !== undefined) {
          out += ESCAPES[e];
          i++;
        } else if (multi && /[ \t\n]/.test(e)) {
          while (i < s.length && /[ \t\n]/.test(s[i])) i++;
        } else fail("bad escape");
      } else {
        out += ch;
        i++;
      }
    }
  }

  function parseLiteralString(multi) {
    const end = multi ? "'''" : "'";
    const idx = s.indexOf(end, i);
    if (idx < 0) fail("unterminated literal string");
    let stop = idx;
    if (multi) while (s[stop + 3] === "'" && stop + 3 < s.length) stop++;
    const out = s.slice(i, stop);
    i = stop + end.length;
    return out;
  }

  function parseString() {
    if (s.startsWith('"""', i)) {
      i += 3;
      if (s[i] === "\n") i++;
      return parseBasicString(true);
    }
    if (s.startsWith("'''", i)) {
      i += 3;
      if (s[i] === "\n") i++;
      return parseLiteralString(true);
    }
    if (s[i] === '"') {
      i++;
      return parseBasicString(false);
    }
    i++;
    return parseLiteralString(false);
  }

  function parseKeyPart() {
    skipSpace();
    if (s[i] === '"' || s[i] === "'") {
      if (s.startsWith('"""', i) || s.startsWith("'''", i)) fail("multi-line key");
      return s[i] === '"' ? (i++, parseBasicString(false)) : (i++, parseLiteralString(false));
    }
    const m = /^[A-Za-z0-9_-]+/.exec(s.slice(i, i + 200));
    if (!m) fail("bad key");
    i += m[0].length;
    return m[0];
  }

  function parseKeyPath() {
    const parts = [parseKeyPart()];
    for (;;) {
      skipSpace();
      if (s[i] !== ".") break;
      i++;
      parts.push(parseKeyPart());
    }
    return parts;
  }

  function parseValue() {
    skipSpace();
    const ch = s[i];
    if (ch === '"' || ch === "'") return parseString();
    if (ch === "[") {
      i++;
      const arr = [];
      for (;;) {
        skipAll();
        if (s[i] === "]") {
          i++;
          return arr;
        }
        arr.push(parseValue());
        skipAll();
        if (s[i] === ",") i++;
        else if (s[i] !== "]") fail("expected , or ]");
      }
    }
    if (ch === "{") {
      i++;
      const obj = {};
      for (;;) {
        skipAll();
        if (s[i] === "}") {
          i++;
          return obj;
        }
        const path = parseKeyPath();
        skipSpace();
        if (s[i] !== "=") fail("expected =");
        i++;
        assignPath(obj, path, parseValue());
        skipAll();
        if (s[i] === ",") i++;
        else if (s[i] !== "}") fail("expected , or }");
      }
    }
    const m = /^[^\s,\]}#]+(?: \d{2}:\d{2}[^\s,\]}#]*)?/.exec(s.slice(i, i + 200));
    if (!m) fail("bad value");
    i += m[0].length;
    const raw = m[0];
    if (raw === "true") return true;
    if (raw === "false") return false;
    if (/^[+-]?(?:inf|nan)$/.test(raw)) return Number(raw.replace("nan", "NaN").replace("inf", "Infinity"));
    if (/^[+-]?\d[\d_]*$/.test(raw)) return Number(raw.replace(/_/g, ""));
    if (/^[+-]?(?:\d[\d_]*)(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?$/.test(raw)) return Number(raw.replace(/_/g, ""));
    if (/^0[xob][0-9a-fA-F_]+$/.test(raw)) return Number(raw.replace(/_/g, ""));
    if (/^\d{4}-\d{2}-\d{2}|^\d{2}:\d{2}/.test(raw)) return raw;
    return fail(`bad value ${raw}`);
  }

  function checkSafeKey(key) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") fail(`forbidden key ${key}`);
  }

  function descend(base, key) {
    checkSafeKey(key);
    let next = Object.prototype.hasOwnProperty.call(base, key) ? base[key] : undefined;
    if (next === undefined) {
      next = {};
      base[key] = next;
    } else if (Array.isArray(next)) {
      next = next[next.length - 1];
    }
    if (next === null || typeof next !== "object") fail(`key ${key} is not a table`);
    return next;
  }

  function assignPath(base, path, value) {
    let cur = base;
    for (let k = 0; k < path.length - 1; k++) cur = descend(cur, path[k]);
    const last = path[path.length - 1];
    checkSafeKey(last);
    if (Object.prototype.hasOwnProperty.call(cur, last)) fail(`duplicate key ${last}`);
    cur[last] = value;
  }

  let current = root;
  for (;;) {
    skipAll();
    if (i >= s.length) break;
    if (s[i] === "[") {
      const isArray = s[i + 1] === "[";
      i += isArray ? 2 : 1;
      const path = parseKeyPath();
      skipSpace();
      if (isArray ? !s.startsWith("]]", i) : s[i] !== "]") fail("bad table header");
      i += isArray ? 2 : 1;
      let cur = root;
      for (let k = 0; k < path.length - 1; k++) cur = descend(cur, path[k]);
      const last = path[path.length - 1];
      if (isArray) {
        if (cur[last] === undefined) cur[last] = [];
        if (!Array.isArray(cur[last])) fail(`${last} is not an array of tables`);
        const t = {};
        cur[last].push(t);
        current = t;
      } else {
        current = descend(cur, last);
      }
    } else {
      const path = parseKeyPath();
      skipSpace();
      if (s[i] !== "=") fail("expected =");
      i++;
      assignPath(current, path, parseValue());
    }
    skipSpace();
    skipComment();
    if (i < s.length && s[i] !== "\n") fail("unexpected content after value");
  }
  return root;
}

/** Parse a TOML document. Never throws: returns `{ ok, data, error? }`. */
export function parseTomlDocument(text) {
  try {
    return { ok: true, data: parseTomlText(text) };
  } catch (error) {
    return { ok: false, data: {}, error: error instanceof Error ? error.message : String(error) };
  }
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isSkillFolder(path) {
  return existsSync(join(path, "SKILL.md")) || existsSync(join(path, "bmod.toml"));
}

function readManifest(path) {
  try {
    const st = statSync(path);
    if (!st.isFile()) return null;
    if (st.size > MANIFEST_MAX_BYTES) return { ok: false, data: {}, error: `manifest larger than ${MANIFEST_MAX_BYTES} bytes` };
    return parseTomlDocument(readFileSync(path, "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    return { ok: false, data: {}, error: error instanceof Error ? error.message : String(error) };
  }
}

export function discoverSkillRoots(workspaceRoot, { homeDir, bmadRoots } = {}) {
  const roots = [];
  const seen = new Set();
  const add = (abs, rel, kind) => {
    if (!isDir(abs)) return;
    let real = abs;
    try {
      real = realpathSync(abs);
    } catch {}
    const key = process.platform === "win32" ? real.toLowerCase() : real;
    if (seen.has(key)) return;
    seen.add(key);
    roots.push({ abs, rel, kind });
  };
  const projectBases = [workspaceRoot, ...(Array.isArray(bmadRoots) ? [...bmadRoots].reverse() : [])].filter(Boolean);
  const seenBases = new Set();
  for (const base of projectBases) {
    let baseKey = base;
    try {
      baseKey = realpathSync(base);
    } catch {}
    if (process.platform === "win32") baseKey = baseKey.toLowerCase();
    if (seenBases.has(baseKey)) continue;
    seenBases.add(baseKey);
    for (const rel of V7_PROJECT_SKILL_ROOTS) add(join(base, rel), rel, "project");
  }
  let home = homeDir;
  if (home === undefined) {
    try {
      home = homedir();
    } catch {
      home = "";
    }
  }
  if (home) for (const rel of V7_HOME_SKILL_ROOTS) add(join(home, rel), `~/${rel}`, "user");
  return roots;
}

const asStringArray = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

function mergeRetired(retired, data) {
  for (const r of Array.isArray(data.renamed) ? data.renamed : []) {
    if (r && typeof r.from === "string" && typeof r.to === "string" && !retired.renamed.some((x) => x.from === r.from)) {
      retired.renamed.push({ from: r.from, to: r.to });
    }
  }
  for (const name of asStringArray(data.removed)) if (!retired.removed.includes(name)) retired.removed.push(name);
}

export function discoverModuleCatalog(workspaceRoot, { homeDir, bmadRoots, effectiveRoot } = {}) {
  const roots = discoverSkillRoots(workspaceRoot, { homeDir, bmadRoots });
  const folders = new Map();
  const modules = [];
  const skills = [];
  const problems = [];
  const retired = { renamed: [], removed: [] };
  const configBase = resolve(effectiveRoot || workspaceRoot);
  const hasConfig =
    existsSync(join(configBase, "_bmad", "config.toml")) ||
    (Array.isArray(bmadRoots) && bmadRoots.some((r) => existsSync(join(r, "_bmad", "config.toml"))));

  for (const root of roots) {
    let found = [];
    try {
      const top = readdirSync(root.abs).sort();
      for (const name of top) {
        const p = join(root.abs, name);
        if (!isDir(p)) continue;
        if (isSkillFolder(p)) found.push({ name, path: p });
        else {
          try {
            for (const inner of readdirSync(p).sort()) {
              const ip = join(p, inner);
              if (isDir(ip) && isSkillFolder(ip)) found.push({ name: inner, path: ip });
            }
          } catch {}
        }
      }
    } catch (error) {
      problems.push({ kind: "root", root: root.rel, problem: `cannot read root ${root.rel}: ${error.message}` });
      continue;
    }
    for (const { name, path } of found) {
      if (folders.has(name)) continue;
      folders.set(name, path);
      const manifestPath = join(path, "bmod.toml");
      const parsed = readManifest(manifestPath);
      if (!parsed) continue;
      if (!parsed.ok) {
        problems.push({ kind: "manifest", skill: name, problem: `cannot use ${name}/bmod.toml: ${parsed.error}` });
        continue;
      }
      const data = parsed.data;
      const bmod = data.bmod && typeof data.bmod === "object" && !Array.isArray(data.bmod) ? data.bmod : null;
      const skill = data.skill && typeof data.skill === "object" && !Array.isArray(data.skill) ? data.skill : null;
      if (!bmod && !skill) {
        problems.push({ kind: "manifest", skill: name, problem: `${name}/bmod.toml has neither a [bmod] nor a [skill] table` });
        continue;
      }
      if (bmod) {
        const code = typeof bmod.code === "string" ? bmod.code.trim() : "";
        if (!code) {
          problems.push({ kind: "module", skill: name, problem: `${name}: [bmod] has no code` });
        } else if (modules.some((m) => m.code.toLowerCase() === code.toLowerCase())) {
          problems.push({ kind: "module", skill: name, problem: `${name}: module ${code} already recorded` });
        } else {
          const mod = {
            code,
            version: typeof bmod.version === "string" ? bmod.version : "",
            skills: asStringArray(bmod.skills),
            scripts: asStringArray(bmod.scripts),
            configDefaults: bmod.config_defaults && typeof bmod.config_defaults === "object" ? bmod.config_defaults : {},
            configQuestions: Array.isArray(bmod.config_questions) ? bmod.config_questions : [],
            routing: { source: null, routes: [] },
            folder: name
          };
          const routingPath = join(path, "help", "routing.toml");
          if (existsSync(routingPath)) {
            const r = readManifest(routingPath);
            if (r?.ok) {
              mod.routing = { source: `${name}/help/routing.toml`, routes: Array.isArray(r.data.routes) ? r.data.routes : [] };
            } else if (r) {
              problems.push({ kind: "routing", skill: name, problem: `cannot use ${name}/help/routing.toml: ${r.error}` });
            }
          }
          const retiredPath = join(path, "retired.toml");
          if (existsSync(retiredPath)) {
            const rt = readManifest(retiredPath);
            if (rt?.ok) mergeRetired(retired, rt.data);
            else if (rt) problems.push({ kind: "retired", skill: name, problem: `cannot use ${name}/retired.toml: ${rt.error}` });
          }
          modules.push(mod);
        }
      }
      if (skill && existsSync(join(path, "SKILL.md"))) {
        const help = skill.help && typeof skill.help === "object" ? skill.help : {};
        skills.push({
          skill: name,
          module: typeof skill.bmod === "string" ? skill.bmod : "",
          phase: normalizeV7Phase(help.phase),
          persona: typeof help.persona === "string" ? help.persona : "",
          when: typeof help.when === "string" ? help.when : "",
          notWhen: typeof help.not_when === "string" ? help.not_when : "",
          after: asStringArray(help.after)
        });
      }
    }
  }

  const installedSkills = skills.map((s) => s.skill).sort();
  return {
    isV7: hasConfig || modules.length > 0,
    roots: roots.map((r) => ({ rel: r.rel, kind: r.kind })),
    modules: modules.map(({ folder, ...m }) => m),
    skills,
    installedSkills,
    retired,
    problems,
    knowledge: getKnowledgeState(configBase)
  };
}

export function normalizeV7Phase(phase) {
  switch (String(phase || "").toLowerCase()) {
    case "analyze":
      return "1-analysis";
    case "plan":
      return "2-planning";
    case "implement":
    case "validate":
      return "4-implementation";
    default:
      return "anytime";
  }
}

// ---------------------------------------------------------------------------
// Names, successors, profiles
// ---------------------------------------------------------------------------

export const V7_SUCCESSORS = {
  "bmad-prd": "bmad-agent-pm",
  "bmad-spec": "bmad-agent-pm",
  "bmad-ux": "bmad-agent-ux-designer",
  "bmad-architecture": "bmad-agent-architect",
  "bmad-sprint-planning": "bmad-agent-po",
  "bmad-create-epics-and-stories": "bmad-agent-po",
  "bmad-correct-course": "bmad-agent-po",
  "bmad-pm": "bmad-agent-po",
  "bmad-product-brief": "bmad-agent-analyst",
  "bmad-prfaq": "bmad-agent-analyst",
  "bmad-help": "bmad"
};

export const V7_SKILL_PROFILES = {
  "deep-reasoning": [
    "bmad-agent-pm", "bmad-agent-architect", "bmad-agent-po", "bmad-tea", "bmad-tea-test-design",
    "bmad-tea-test-review", "bmad-tea-trace", "bmad-tea-nfr", "bmad-tea-evaluate", "bmad-founder-agent-advisor"
  ],
  "creative-ux": ["bmad-agent-ux-designer", "bmad-creative-agent-director"],
  "agentic-coding": [
    "bmad-agent-dev", "bmad-tea-automate", "bmad-tea-framework", "bmad-loop-setup", "bmad-loop-resolve",
    "bmad-loop-sweep", "bmad-toolsmith"
  ]
};

export function v7ProfileForSkill(skillName) {
  const clean = String(skillName || "").replace(/^\//, "").toLowerCase();
  for (const [profile, names] of Object.entries(V7_SKILL_PROFILES)) if (names.includes(clean)) return profile;
  return null;
}

/** Map a (possibly retired) skill name to its installed successor name, or "". */
export function mapToInstalledSkill(catalog, name) {
  const installed = new Set(catalog?.installedSkills || []);
  let clean = String(name || "").trim().replace(/^\//, "");
  if (!clean) return "";
  if (installed.has(clean)) return clean;
  const renamed = (catalog?.retired?.renamed || []).find((r) => r.from === clean);
  if (renamed && installed.has(renamed.to)) return renamed.to;
  const succ = V7_SUCCESSORS[clean] || (/^bmad-testarch-/.test(clean) ? "bmad-tea-test-design" : "");
  if (succ && installed.has(succ)) return succ;
  return "";
}

/** First installed candidate as `/name`, or "". */
export function resolveInstalledCommand(catalog, ...candidates) {
  const installed = new Set(catalog?.installedSkills || []);
  for (const c of candidates) {
    const clean = String(c || "").replace(/^\//, "");
    if (clean && installed.has(clean)) return `/${clean}`;
  }
  return "";
}

/** Replace every `/bmad-*` token in text with its installed successor; drop unresolvable ones. */
export function sanitizeV7Text(catalog, text) {
  return String(text || "").replace(/(?<![\w.-])\/(bmad(?:-[a-z0-9-]+)?)(?![\w/-]|\.\w)/gi, (m, name) => {
    const mapped = mapToInstalledSkill(catalog, name.toLowerCase());
    return mapped ? `/${mapped}` : "the matching installed BMAD skill";
  });
}

export function buildSynthesisSkillConstraint(scan) {
  const cat = scan?.moduleCatalog;
  if (!cat?.isV7) return "";
  if (!cat.installedSkills.length) return "No BMAD skills are installed; return an empty recommendations array.";
  return `Only recommend these installed skills (no others exist): ${cat.installedSkills.map((n) => `/${n}`).join(", ")}.`;
}

// ---------------------------------------------------------------------------
// Skill-install path classification
// ---------------------------------------------------------------------------

export function isUpstreamSkillInstallPath(path) {
  const p = String(path || "").replace(/\\/g, "/").replace(/^\.\//, "");
  return /(?:^|\/)(?:\.agents|\.zcode|\.claude)\/skills(?:\/|$)/.test(p) || /(?:^|\/)skills-lock\.json$/.test(p);
}

// ---------------------------------------------------------------------------
// knowledge.py digest enrichment (off the scan hot path, cached)
// ---------------------------------------------------------------------------

export const KNOWLEDGE_DIGEST_TIMEOUT_MS = 2500;
export const KNOWLEDGE_DIGEST_RETRY_MS = 60000;

const knowledgeCache = new Map();

function getKnowledgeState(workspaceRoot) {
  const entry = knowledgeCache.get(workspaceRoot);
  if (entry) return { status: entry.status, checkedAt: entry.checkedAt, skillDiff: entry.skillDiff || [] };
  if (process.env.BMAD_COMPANION_DISABLE_UV === "1") return { status: "disabled", checkedAt: null, skillDiff: [] };
  return { status: "idle", checkedAt: null, skillDiff: [] };
}

export function resetKnowledgeCache() {
  knowledgeCache.clear();
}

function defaultRunDigest(args, timeoutMs) {
  return new Promise((resolveRun) => {
    let out = "";
    let done = false;
    let child;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolveRun(r);
    };
    const timer = setTimeout(() => {
      try {
        child?.kill();
      } catch {}
      finish({ status: "timeout", stdout: out });
    }, timeoutMs);
    try {
      child = spawn("uv", args, { shell: false, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      finish({ status: "unavailable", stdout: "" });
      return;
    }
    child.stdout.on("data", (d) => {
      if (out.length < 1_000_000) out += d;
    });
    child.on("error", () => finish({ status: "unavailable", stdout: "" }));
    child.on("close", (code) => finish({ status: code === 0 ? "ok" : "unavailable", stdout: out }));
  });
}

/**
 * Cross-check the pure-Node skill list against `knowledge.py --digest`.
 * Never changes emitted commands; only updates telemetry (`knowledge` state).
 * `deps.run(args, timeoutMs)` and `deps.now()` are injectable for tests.
 */
export async function refreshKnowledgeDigest(workspaceRoot, { deps = {}, homeDir, timeoutMs, bmadRoots, effectiveRoot } = {}) {
  const now = deps.now || Date.now;
  const root = resolve(effectiveRoot || workspaceRoot);
  if (process.env.BMAD_COMPANION_DISABLE_UV === "1") {
    knowledgeCache.set(root, { status: "disabled", checkedAt: new Date(now()).toISOString(), at: now() });
    return getKnowledgeState(root);
  }
  const script = join(root, "_bmad", "scripts", "knowledge.py");
  if (!existsSync(script)) {
    knowledgeCache.set(root, { status: "unavailable", checkedAt: new Date(now()).toISOString(), at: now() });
    return getKnowledgeState(root);
  }
  const prev = knowledgeCache.get(root);
  if (prev && (prev.status === "enriched" || now() - prev.at < KNOWLEDGE_DIGEST_RETRY_MS)) {
    return getKnowledgeState(root);
  }
  const roots = discoverSkillRoots(workspaceRoot, { homeDir, bmadRoots });
  const args = ["run", script];
  for (const r of roots) args.push("--root", r.abs);
  args.push("--project-root", root, "--digest");
  const run = deps.run || defaultRunDigest;
  const res = await run(args, timeoutMs ?? KNOWLEDGE_DIGEST_TIMEOUT_MS);
  const status = res?.status === "ok" ? "enriched" : res?.status === "timeout" ? "timeout" : "unavailable";
  let skillDiff = [];
  if (status === "enriched") {
    const local = new Set(discoverModuleCatalog(workspaceRoot, { homeDir, bmadRoots, effectiveRoot: root }).installedSkills);
    const digestNames = new Set((String(res.stdout || "").match(/\bbmad(?:-[a-z0-9]+)*\b/g) || []));
    skillDiff = [...local].filter((n) => !digestNames.has(n));
  }
  knowledgeCache.set(root, { status, checkedAt: new Date(now()).toISOString(), at: now(), skillDiff });
  return getKnowledgeState(root);
}
