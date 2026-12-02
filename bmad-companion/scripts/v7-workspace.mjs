// Pure-Node BMAD v7 workspace resolution (E02): _bmad/ root discovery, layered TOML config,
// active-initiative scoping, draft-document detection, stale-script / v6 diagnostics, and the
// guarded script-bridge primitives. Node built-ins only; never spawns anything during a scan.
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import {
  closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync
} from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { discoverSkillRoots, parseTomlDocument } from "./v7-catalog.mjs";

const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const readText = (p) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
const readTextPrefix = (p, maxBytes = 30 * 1024) => {
  let fd = -1;
  try {
    const st = statSync(p);
    if (!st.isFile()) return "";
    const len = Math.min(st.size, maxBytes);
    if (len <= 0) return "";
    fd = openSync(p, "r");
    const buf = Buffer.allocUnsafe(len);
    const bytesRead = readSync(fd, buf, 0, len, 0);
    return buf.toString("utf8", 0, bytesRead);
  } catch {
    return "";
  } finally {
    if (fd !== -1) try { closeSync(fd); } catch {}
  }
};
const norm = (p) => String(p).replace(/\\/g, "/");
const sameDir = (a, b) => {
  try { return realpathSync(a) === realpathSync(b); } catch { return resolve(a) === resolve(b); }
};
const isInside = (root, target) => {
  const rel = relative(resolve(root), resolve(target));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

const isInsideReal = (roots, target) => {
  let targetReal = resolve(target);
  try { targetReal = realpathSync(target); } catch {}
  return roots.some((r) => {
    let rootReal = resolve(r);
    try { rootReal = realpathSync(r); } catch {}
    return isInside(rootReal, targetReal);
  });
};

function findBmadDirUp(start, { stopAt = "", maxUp = 8 } = {}) {
  let dir = resolve(start);
  const stop = stopAt ? resolve(stopAt) : "";
  for (let i = 0; i <= maxUp; i += 1) {
    if (isDir(join(dir, "_bmad"))) return dir;
    if (stop && sameDir(dir, stop)) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return "";
}

/** Linked worktree: walk up for `.git` file → gitdir → commondir → `{ worktreeRoot, mainRoot }` (or null). */
function resolveWorktreeRoots(workspaceRoot) {
  let dir = resolve(workspaceRoot);
  for (;;) {
    const gitPath = join(dir, ".git");
    if (isDir(gitPath)) return null;
    if (isFile(gitPath)) {
      const m = /^gitdir:\s*(.+)$/m.exec(readText(gitPath));
      if (m) {
        const gitDir = resolve(dir, m[1].trim());
        const commonRaw = readText(join(gitDir, "commondir")).trim();
        if (commonRaw) {
          const common = resolve(gitDir, commonRaw);
          if (basename(common) === ".git" && isDir(common)) {
            return { worktreeRoot: dir, mainRoot: dirname(common) };
          }
        }
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Linked worktree: `.git` file → gitdir → commondir → main checkout root (or ""). */
function resolveWorktreeMain(workspaceRoot) {
  return resolveWorktreeRoots(workspaceRoot)?.mainRoot || "";
}

/** Minimal INI read of `[bmad] workspace = <path>` from `.git/config`. */
function readBmadWorkspaceLink(workspaceRoot) {
  const cfg = readText(join(workspaceRoot, ".git", "config"));
  if (!cfg) return "";
  let inBmad = false;
  for (const line of cfg.split(/\r?\n/)) {
    const sec = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (sec) { inBmad = sec[1].trim().toLowerCase() === "bmad"; continue; }
    const kv = inBmad && /^\s*workspace\s*=\s*(.+?)\s*$/.exec(line);
    if (kv) return kv[1].replace(/^"(.*)"$/, "$1");
  }
  return "";
}

function readRootConfigSummary(root) {
  const parsed = parseTomlDocument(readText(join(root, "_bmad", "config.toml")));
  return parsed.ok ? parsed.data : {};
}

export function resolveBmadRoots(workspaceRoot) {
  const ws = resolve(workspaceRoot);
  const result = {
    workspaceRoot: ws, effectiveRoot: ws, bmadRoots: [], workspaceMode: "none",
    configUserReadOnly: false, workspaceLink: null, worktreeMain: ""
  };
  let local = isDir(join(ws, "_bmad")) ? ws : "";
  const wt = resolveWorktreeRoots(ws);
  const main = wt?.mainRoot || "";
  if (main) result.worktreeMain = main;
  if (!local && wt) local = findBmadDirUp(ws, { stopAt: wt.worktreeRoot });
  if (!local && main && isDir(join(main, "_bmad"))) {
    local = main;
    result.configUserReadOnly = true;
    result.workspaceMode = "worktree";
  }
  if (!local && !wt) local = findBmadDirUp(ws);

  let outer = "";
  const linkRaw = readBmadWorkspaceLink(ws);
  if (linkRaw) {
    const target = resolve(ws, linkRaw);
    let status = "ok";
    if (!linkRaw.trim()) status = "invalid";
    else if (!existsSync(target)) status = "missing";
    else if (!isDir(target)) status = "not_dir";
    else if (!isDir(join(target, "_bmad"))) status = "missing_bmad";
    result.workspaceLink = { raw: linkRaw, target: norm(target), status };
    if (status === "ok" && !(local && sameDir(local, target))) outer = target;
  }

  const roots = [];
  if (outer) roots.push(outer);
  if (local) roots.push(local);
  const standalone = local ? readRootConfigSummary(local)?.core?.standalone === true : false;
  const finalRoots = outer && local && standalone ? [local] : roots;
  result.bmadRoots = finalRoots.map(norm);
  if (finalRoots.length) result.effectiveRoot = resolve(finalRoots[finalRoots.length - 1]);
  if (outer && local && !standalone) result.workspaceMode = "polyrepo";
  else if (result.workspaceMode === "none" && finalRoots.length) result.workspaceMode = "single";
  result.standalone = standalone;
  return result;
}

export function resolveAuthorizedRoots(workspaceRoot, extra = "") {
  const info = typeof workspaceRoot === "object" ? workspaceRoot : null;
  const roots = info ? [info.workspaceRoot, info.effectiveRoot, ...info.bmadRoots] : [resolve(workspaceRoot)];
  if (!info) {
    const r = resolveBmadRoots(workspaceRoot);
    roots.push(r.effectiveRoot, ...r.bmadRoots);
  }
  const out = new Set(roots.filter(Boolean).map((r) => resolve(r)));
  if (extra && [...out].some((r) => isInside(r, extra))) out.add(resolve(extra));
  return [...out];
}

function deepMerge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}

function anchor(value, projectRoot, key) {
  if (typeof value === "string") {
    let v = value.replace(/\{project-root\}/g, norm(projectRoot));
    if (/(?:_folder|_artifacts|_dir|_path)$/.test(key || "") && v && !isAbsolute(v) && !/^[a-zA-Z]:/.test(v)) v = norm(resolve(projectRoot, v));
    return v;
  }
  if (Array.isArray(value)) return value.map((x) => anchor(x, projectRoot, key));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, anchor(v, projectRoot, k)]));
  return value;
}

function safeLayer(file, projectRoot, problems, { allowSymlink = true } = {}) {
  if (!existsSync(file)) return null;
  try {
    if (!allowSymlink && lstatSync(file).isSymbolicLink()) {
      problems.push({ file: norm(file), error: "symlinked config ignored" });
      return null;
    }
  } catch {}
  const parsed = parseTomlDocument(readText(file));
  if (!parsed.ok) { problems.push({ file: norm(file), error: parsed.error }); return null; }
  return anchor(parsed.data, projectRoot);
}

const CONTAINER_PREFIX = /^(?:program|initiative|epic)-/;

export function discoverInitiatives(outputFolder) {
  const out = [];
  try {
    for (const d of readdirSync(outputFolder, { withFileTypes: true })) {
      if (!d.isDirectory() || !CONTAINER_PREFIX.test(d.name)) continue;
      out.push(d.name);
      if (d.name.startsWith("program-")) {
        try {
          for (const sub of readdirSync(join(outputFolder, d.name, "tickets"), { withFileTypes: true })) {
            if (sub.isDirectory() && sub.name.startsWith("initiative-")) {
              out.push(`${d.name}/tickets/${sub.name}`);
            }
          }
        } catch {}
      }
    }
    return out.sort();
  } catch { return []; }
}

export function resolveBmadConfig(rootsInfo, { configDefaults = {} } = {}) {
  const problems = [];
  let config = { ...configDefaults };
  let rules = 0;
  let userFallbackUsed = false;
  for (const root of rootsInfo.bmadRoots.map((r) => resolve(r))) {
    const dir = join(root, "_bmad");
    for (const name of ["config.toml", join("custom", "config.toml")]) {
      const layer = safeLayer(join(dir, name), root, problems);
      if (layer) config = deepMerge(config, layer);
    }
    let userFile = join(dir, "custom", "config.user.toml");
    if (!existsSync(userFile) && rootsInfo.worktreeMain && root !== rootsInfo.worktreeMain) {
      const fb = join(rootsInfo.worktreeMain, "_bmad", "custom", "config.user.toml");
      if (existsSync(fb)) { userFile = fb; userFallbackUsed = true; }
    }
    const user = safeLayer(userFile, userFallbackUsed ? (rootsInfo.worktreeMain || root) : root, problems, { allowSymlink: false });
    if (user) config = deepMerge(config, user);
    for (const rf of ["rules.toml", "rules.user.toml"]) {
      const p = join(dir, "custom", rf);
      if (existsSync(p)) rules += 1;
    }
  }
  const core = config.core || {};
  const effective = resolve(rootsInfo.effectiveRoot);
  let outputFolder = typeof core.output_folder === "string" && core.output_folder ? resolve(effective, core.output_folder) : join(effective, "_bmad-output");
  const authorized = resolveAuthorizedRoots(rootsInfo, outputFolder);
  if (!authorized.some((r) => isInside(r, outputFolder)) || (existsSync(outputFolder) && !isInsideReal(authorized, outputFolder))) {
    problems.push({ file: "core.output_folder", error: "output_folder outside authorized roots; using default" });
    outputFolder = join(effective, "_bmad-output");
  }
  const availableInitiatives = discoverInitiatives(outputFolder);
  const requested = typeof core.active_initiative === "string" ? core.active_initiative.trim() : "";
  const activeInitiative = requested && availableInitiatives.includes(requested) ? requested : "";
  return {
    config,
    projectName: typeof core.project_name === "string" ? core.project_name : "",
    outputFolder: norm(outputFolder),
    standalone: core.standalone === true,
    testArtifacts: config?.modules?.tea?.test_artifacts || "",
    requestedInitiative: requested,
    activeInitiative,
    availableInitiatives,
    rulesCount: rules,
    userConfigFallback: userFallbackUsed,
    problems
  };
}

const SHARED_SCRIPTS = new Set([
  "bmod_utils.py",
  "config_utils.py",
  "frontmatter.py",
  "knowledge.py",
  "list_templates.py",
  "render_skill.py",
  "resolve_config.py",
  "resolve_customization.py",
  "roster.py",
  "setup_check.py"
]);

const V6_LEFTOVERS = [
  ["_bmad", "_config", "manifest.yaml"],
  ["_bmad", "_config", "files-manifest.csv"],
  ["_bmad", "_config", "skill-manifest.csv"],
  ["_bmad", "_config", "bmad-help.csv"],
  ["_bmad", "_config"],
  ["_bmad", "config.user.toml"],
  ["_bmad", "core", "config.yaml"],
  ["_bmad", "core", "module-help.csv"],
  ["_bmad", "core", "v6-shims"],
  ["_bmad", "bmm", "config.yaml"],
  ["_bmad", "bmm", "module-help.csv"],
  ["_bmad", "bmm", "v6-shims"]
];

const V6_KEYS = [
  ["core", "user_name"],
  ["core", "communication_language"],
  ["core", "document_output_language"],
  ["modules", "bmm", "user_skill_level"],
  ["modules", "bmm", "planning_artifacts"],
  ["modules", "bmm", "implementation_artifacts"],
  ["modules", "bmm", "project_knowledge"]
];

const normalizeEol = (s) => (s.includes("\r\n") ? s.replace(/\r\n/g, "\n") : s);
const filesMatchEol = (a, b) => {
  try {
    const ba = readFileSync(a);
    const bb = readFileSync(b);
    if (ba.equals(bb)) return true;
    if (!ba.includes(13) && !bb.includes(13)) return false;
    return normalizeEol(ba.toString("utf8")) === normalizeEol(bb.toString("utf8"));
  } catch {
    return false;
  }
};

function findModuleSkillDir(skillRoots, modCode) {
  const candidates = [`bmod-${modCode}`, `bmad-${modCode}`, modCode];
  for (const base of skillRoots) {
    for (const c of candidates) {
      const dir = join(base, c);
      const manifest = join(dir, "bmod.toml");
      if (isFile(manifest)) {
        const parsed = parseTomlDocument(readText(manifest));
        if (parsed.ok && String(parsed.data?.bmod?.code || "").toLowerCase() === modCode.toLowerCase()) return dir;
      }
    }
    try {
      for (const entry of readdirSync(base, { withFileTypes: true })) {
        const dir = join(base, entry.name);
        if (!isDir(dir)) continue;
        const manifest = join(dir, "bmod.toml");
        if (!isFile(manifest)) continue;
        const parsed = parseTomlDocument(readText(manifest));
        if (parsed.ok && String(parsed.data?.bmod?.code || "").toLowerCase() === modCode.toLowerCase()) return dir;
      }
    } catch {}
  }
  return "";
}

export function detectWorkspaceDiagnostics(rootsInfo, { catalog, resolved, sourceRoots = [], homeDir } = {}) {
  const effective = rootsInfo.effectiveRoot;
  const staleScripts = [];
  const scriptsDir = join(effective, "_bmad", "scripts");
  const discoveredRoots = discoverSkillRoots(rootsInfo.workspaceRoot, { homeDir, bmadRoots: rootsInfo.bmadRoots }).map((r) => r.abs);
  const allSkillBases = [...sourceRoots, ...discoveredRoots];
  const sources = [];
  for (const base of allSkillBases) {
    const d = join(base, "bmad", "scripts");
    if (isDir(d) && !sources.some((s) => sameDir(s, d))) sources.push(d);
  }
  if (sources.length) {
    const src = sources[0];
    const seenNames = new Set();
    if (isDir(scriptsDir)) {
      for (const name of readdirSync(scriptsDir).filter((n) => n.endsWith(".py")).sort()) {
        seenNames.add(name);
        const packaged = join(src, name);
        if (!isFile(packaged)) continue;
        if (!filesMatchEol(join(scriptsDir, name), packaged)) staleScripts.push(name);
      }
    }
    if (existsSync(join(effective, "_bmad", "config.toml"))) {
      for (const name of [...SHARED_SCRIPTS].sort()) {
        if (seenNames.has(name)) continue;
        const packaged = join(src, name);
        if (isFile(packaged) && !isFile(join(scriptsDir, name))) staleScripts.push(name);
      }
    }
  }

  for (const mod of catalog?.modules || []) {
    if (!Array.isArray(mod.scripts) || !mod.scripts.length) continue;
    const modDir = findModuleSkillDir(allSkillBases, mod.code);
    if (!modDir) continue;
    for (const relScript of mod.scripts) {
      const parts = String(relScript).split(/[\\/]+/).filter(Boolean);
      if (!parts.length) continue;
      const packaged = join(modDir, ...parts);
      if (!isFile(packaged)) continue;
      const placedRel = parts[0] === "scripts" ? parts.slice(1) : parts;
      const placed = join(effective, "_bmad", mod.code, "scripts", ...placedRel);
      if (!isFile(placed) || !filesMatchEol(placed, packaged)) {
        staleScripts.push(`${mod.code}/${placedRel.join("/")}`);
      }
    }
  }

  const unansweredQuestions = [];
  for (const mod of catalog?.modules || []) {
    for (const q of mod.configQuestions || []) {
      if (!q || !q.key) continue;
      const answered = resolved?.config?.modules?.[mod.code]?.[q.key];
      if (answered === undefined) unansweredQuestions.push({ module: mod.code, key: q.key });
    }
  }

  const v6Leftovers = V6_LEFTOVERS.map((p) => join(effective, ...p)).filter((p) => existsSync(p)).map((p) => norm(relative(effective, p)));
  const sprint = join(resolved?.outputFolder || join(effective, "_bmad-output"), "implementation-artifacts", "sprint-status.yaml");
  if (existsSync(sprint)) v6Leftovers.push(norm(relative(effective, sprint)));
  for (const keyPath of V6_KEYS) {
    let cur = resolved?.config;
    for (const seg of keyPath) cur = cur && typeof cur === "object" ? cur[seg] : undefined;
    if (cur !== undefined) v6Leftovers.push(`config:${keyPath.join(".")}`);
  }
  const hasV7 = rootsInfo.bmadRoots.length > 0 && (catalog?.isV7 || existsSync(join(effective, "_bmad", "config.toml")));
  const migrationCandidate = Boolean(hasV7 && v6Leftovers.length > 0);

  let workspaceMode = "v6-legacy";
  if (hasV7) workspaceMode = staleScripts.length || unansweredQuestions.length ? "v7-stale" : "v7-configured";
  return { workspaceMode, staleScripts, unansweredQuestions, v6Leftovers, migrationCandidate };
}

const OPEN_MARKERS = [/<!--\s*open\s*-->/gi, /^\s*(?:[-*]\s*)?Open question:/gim, /^\s*(?:[-*]\s*)?Unknown:/gim];

export function detectDraftDocs(files) {
  const docs = [];
  for (const f of files) {
    if (!f.name.endsWith(".md")) continue;
    const text = readTextPrefix(f.fullPath, 30 * 1024);
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!fm) continue;
    const status = /^status:\s*["']?([\w-]+)["']?\s*$/m.exec(fm[1]);
    if (!status || status[1].toLowerCase() !== "draft") continue;
    const body = text.slice(fm[0].length);
    const openSectionCount = OPEN_MARKERS.reduce((n, re) => n + (body.match(re) || []).length, 0);
    if (openSectionCount === 0) continue;
    const title = /^title:\s*["']?(.+?)["']?\s*$/m.exec(fm[1]);
    docs.push({ name: f.name, relPath: f.relPath, title: title ? title[1] : f.name, openSectionCount });
  }
  return docs;
}

// ---------------------------------------------------------------------------
// Mutation primitives
// ---------------------------------------------------------------------------
const lockChains = new Map();
export function withWorkspaceMutationLock(root, fn) {
  const key = resolve(root);
  const prev = lockChains.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  const tail = run.catch(() => {});
  lockChains.set(key, tail);
  tail.then(() => { if (lockChains.get(key) === tail) lockChains.delete(key); });
  return run;
}

export function setActiveInitiative(workspaceRoot, initiativeId) {
  const info = resolveBmadRoots(workspaceRoot);
  if (!info.bmadRoots.length) return { ok: false, error: "No _bmad/ root found." };
  if (info.configUserReadOnly) return { ok: false, error: "config.user.toml is read-only in a linked worktree fallback." };
  const resolved = resolveBmadConfig(info);
  const cleanId = norm(String(initiativeId ?? "").trim());
  const isClear = cleanId === "";
  if (
    !isClear &&
    (!/^(?:(?:program|initiative|epic)-[\w.-]+|program-[\w.-]+\/tickets\/initiative-[\w.-]+)$/.test(cleanId) ||
      !resolved.availableInitiatives.includes(cleanId))
  ) {
    return { ok: false, error: `Unknown initiative: ${initiativeId}` };
  }
  const dir = join(info.effectiveRoot, "_bmad", "custom");
  const file = join(dir, "config.user.toml");
  if (!isInside(info.effectiveRoot, file)) return { ok: false, error: "Target escapes workspace." };
  try {
    if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) return { ok: false, error: "Refusing to write through symlinked _bmad/custom directory." };
    if (existsSync(file) && lstatSync(file).isSymbolicLink()) return { ok: false, error: "Refusing to write through symlinked config.user.toml." };
  } catch {}
  if (isClear && !existsSync(file)) {
    return { ok: true, activeInitiative: "", file: norm(file) };
  }
  const original = existsSync(file) ? readFileSync(file, "utf8") : "";
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original ? original.split(/\r?\n/) : [];
  const section = lines.findIndex((l) => /^\s*\[core\]\s*$/.test(l));
  let keyAt = -1;
  if (section !== -1) {
    for (let i = section + 1; i < lines.length; i += 1) {
      if (/^\s*\[/.test(lines[i])) break;
      if (/^\s*active_initiative\s*=/.test(lines[i])) { keyAt = i; break; }
    }
    if (isClear) {
      if (keyAt !== -1) lines.splice(keyAt, 1);
    } else {
      const line = `active_initiative = "${cleanId}"`;
      if (keyAt !== -1) lines[keyAt] = line;
      else lines.splice(section + 1, 0, line);
    }
  } else if (!isClear) {
    const line = `active_initiative = "${cleanId}"`;
    if (lines.length && lines[lines.length - 1] !== "") lines.push("");
    lines.push("[core]", line, "");
  }
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, lines.join(eol), "utf8");
    renameSync(tmp, file);
  } catch (error) {
    try { unlinkSync(tmp); } catch {}
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  return { ok: true, activeInitiative: cleanId, file: norm(file) };
}

let uvCache = null;
let uvProbePromise = null;

export const UV_FALLBACK_MESSAGE =
  "uv is required to run BMAD v7 Python scripts. Pure-Node scanning and initiative switching remain active; install uv (https://docs.astral.sh/uv/) and retry.";
const MAX_SCRIPT_OUTPUT_BYTES = 64 * 1024;
const TIER1_TIMEOUT_MS = 8000;
const TIER2_TIMEOUT_MS = 30000;

export function probeUvAvailabilitySyncHint(env = process.env, { ignoreCache = false } = {}) {
  if (env.BMAD_COMPANION_DISABLE_UV === "1") return false;
  const names = process.platform === "win32" ? ["uv.exe", "uv.cmd", "uv"] : ["uv"];
  const hasInPath = String(env.PATH || env.Path || "")
    .split(delimiter)
    .filter(Boolean)
    .some((dir) => names.some((n) => existsSync(join(dir, n))));
  if (!hasInPath) return false;
  if (!ignoreCache && uvCache === false) return false;
  return true;
}

export function probeUvAvailability({ timeoutMs = 1500, force = false } = {}) {
  if (process.env.BMAD_COMPANION_DISABLE_UV === "1") {
    uvCache = false;
    return Promise.resolve(false);
  }
  if (!probeUvAvailabilitySyncHint(process.env, { ignoreCache: force })) {
    uvCache = false;
    return Promise.resolve(false);
  }
  if (!force && uvCache !== null) return Promise.resolve(uvCache);
  if (uvProbePromise) return uvProbePromise;
  uvProbePromise = new Promise((done) => {
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; uvCache = v; uvProbePromise = null; done(v); } };
    try {
      const child = spawn("uv", ["--version"], { shell: false, stdio: "ignore", windowsHide: true });
      const timer = setTimeout(() => { try { child.kill(); } catch {} finish(false); }, timeoutMs);
      child.on("error", () => { clearTimeout(timer); finish(false); });
      child.on("exit", (code) => { clearTimeout(timer); finish(code === 0); });
    } catch { finish(false); }
  });
  return uvProbePromise;
}

export function resetUvProbeCache() { uvCache = null; uvProbePromise = null; }

export const BMAD_SCRIPT_REGISTRY = Object.freeze({
  "tickets-status": {
    tier: 1,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["status"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Ticket Status",
    description: "Report resolved ticket tree status",
    summary: "Runs read-only tickets.py status on the active initiative."
  },
  "tickets-list": {
    tier: 1,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["status"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Ticket Status",
    description: "List tickets (alias for tickets-status)",
    summary: "Runs read-only tickets.py status on the active initiative."
  },
  "tickets-next": {
    tier: 1,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["next"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Next Ready Tickets",
    description: "List tickets whose prerequisites are met",
    summary: "Runs read-only tickets.py next on the active initiative."
  },
  "setup-status": {
    tier: 1,
    script: ".zcode/skills/bmad/scripts/setup.py",
    fallbackScripts: [".agents/skills/bmad/scripts/setup.py", ".claude/skills/bmad/scripts/setup.py"],
    args: ["--status"],
    noCache: true,
    needsProjectRootFlag: true,
    needsSkillFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Check BMAD Setup",
    description: "Report installed BMAD modules without changing files",
    summary: "Runs read-only setup.py --status to inspect installed modules, stale scripts, and setup questions."
  },
  "setup-check": {
    tier: 1,
    script: "_bmad/scripts/setup_check.py",
    fallbackScripts: [".zcode/skills/bmad/scripts/setup_check.py", ".agents/skills/bmad/scripts/setup_check.py"],
    args: [],
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Setup Check",
    description: "Report setup state",
    summary: "Runs read-only setup check."
  },
  "resolve-config": {
    tier: 1,
    script: "_bmad/scripts/resolve_config.py",
    args: [],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Resolve BMAD Config",
    description: "Resolve merged _bmad/ config",
    summary: "Runs read-only resolve_config.py across _bmad/ TOML layers."
  },
  "migrate-check": {
    tier: 1,
    script: ".zcode/skills/bmad/scripts/migrate_v6.py",
    fallbackScripts: [".agents/skills/bmad/scripts/migrate_v6.py", ".claude/skills/bmad/scripts/migrate_v6.py"],
    args: [],
    needsProjectRootFlag: true,
    needsSkillFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Check v6 Migration",
    description: "Report legacy v6 traces in _bmad/ without modifying files",
    summary: "Runs read-only migrate_v6.py report to list legacy v6 leftovers."
  },
  "knowledge-digest": {
    tier: 1,
    script: "_bmad/scripts/knowledge.py",
    args: ["--digest"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER1_TIMEOUT_MS,
    title: "Knowledge Digest",
    description: "Generate compact BMAD routing and skill digest",
    summary: "Runs read-only knowledge.py --digest."
  },
  "setup-refresh": {
    tier: 2,
    script: ".zcode/skills/bmad/scripts/setup.py",
    fallbackScripts: [".agents/skills/bmad/scripts/setup.py", ".claude/skills/bmad/scripts/setup.py"],
    args: [],
    noCache: true,
    needsProjectRootFlag: true,
    needsSkillFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Refresh BMAD Setup",
    description: "Refresh _bmad/ scripts and config",
    summary: "Refreshes _bmad/ Python scripts and central config defaults from installed BMAD module skills.",
    sideEffects: [
      "Updates helper scripts in _bmad/scripts/ and _bmad/<module>/scripts/",
      "Refreshes _bmad/config.toml defaults while preserving _bmad/custom/ overrides"
    ]
  },
  "migrate-clean": {
    tier: 2,
    script: ".zcode/skills/bmad/scripts/migrate_v6.py",
    fallbackScripts: [".agents/skills/bmad/scripts/migrate_v6.py", ".claude/skills/bmad/scripts/migrate_v6.py"],
    args: ["--clean"],
    needsProjectRootFlag: true,
    needsSkillFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Clean & Migrate v6 Leftovers",
    description: "Back up _bmad/ and remove v6 leftovers",
    summary: "Creates a backup of _bmad/ and removes legacy v6 files and unused customization keys.",
    sideEffects: [
      "Creates a timestamped .v6-v7-migration-backup-* copy of _bmad/",
      "Removes legacy v6 config and manifest traces from _bmad/"
    ]
  },
  "tickets-mark": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["mark"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Mark Ticket Status",
    description: "Set ticket status in plan frontmatter",
    summary: "Updates ticket execution status in plan-<id>-*.md frontmatter.",
    sideEffects: [
      "Modifies plan-<id>-*.md frontmatter status/blocked fields",
      "Saves .bak pre-snapshots before writing"
    ]
  },
  "tickets-pull": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["pull"],
    needsProjectRootFlag: true,
    externalSync: true,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Pull Ticket Leaf File",
    description: "Write an entry's leaf file",
    summary: "Pulls ticket data and writes or updates its leaf markdown file.",
    sideEffects: [
      "Creates or updates ticket leaf markdown file",
      "Saves .bak pre-snapshots before writing"
    ]
  },
  "tickets-mirror": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["mirror"],
    needsProjectRootFlag: true,
    externalSync: true,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Mirror External Tracker",
    description: "Sync external tracker status into local ticket files",
    summary: "Mirrors external tracker status updates into local ticket leaf files.",
    sideEffects: [
      "Queries configured external tracker store and updates local leaf files",
      "Saves .bak pre-snapshots before writing"
    ]
  },
  "tickets-move": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["move"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Move Ticket",
    description: "Move an entry, its leaf file, and its plan to another folder",
    summary: "Moves a ticket entry, leaf file, and plan to another container and rewrites dependencies.",
    sideEffects: [
      "Updates source and destination tickets.toml and moves leaf/plan files",
      "Saves .bak pre-snapshots before writing"
    ]
  },
  "tickets-add": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["add"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Add Ticket Entry",
    description: "Append an entry to tickets.toml",
    summary: "Appends a new ticket entry to the container tickets.toml.",
    sideEffects: [
      "Appends a new [[entry]] to tickets.toml",
      "Saves .bak pre-snapshots before writing"
    ]
  },
  "tickets-note": {
    tier: 2,
    script: "_bmad/method/scripts/tickets.py",
    fallbackScripts: [".zcode/skills/bmod-method/scripts/tickets.py", ".agents/skills/bmod-method/scripts/tickets.py"],
    args: ["note"],
    needsProjectRootFlag: true,
    externalSync: false,
    timeoutMs: TIER2_TIMEOUT_MS,
    title: "Add Ticket Note",
    description: "Add a note to a ticket",
    summary: "Appends a note to a ticket markdown file before build starts.",
    sideEffects: [
      "Modifies target ticket markdown file",
      "Saves .bak pre-snapshots before writing"
    ]
  }
});

function confirmationTokenFor(root, action, args) {
  return createHash("sha256").update(JSON.stringify([resolve(root), action, args])).digest("hex");
}

function resolveRegistryScript(root, info, entry) {
  const authorized = resolveAuthorizedRoots(info);
  const searchRoots = [...new Set([resolve(root), ...info.bmadRoots.map((r) => resolve(r))])];
  const candidates = [entry.script, ...(entry.fallbackScripts || [])];
  for (const baseRoot of searchRoots) {
    for (const rel of candidates) {
      const p = resolve(baseRoot, rel);
      if (isInside(baseRoot, p) && isInsideReal(authorized, p) && isFile(p)) return p;
    }
  }
  return "";
}

const FORBIDDEN_PINNED_FLAGS = new Set(["--project-root", "-p", "--skill", "--root", "--no-workspace"]);
const FORBIDDEN_TIER1_FLAGS = new Set([
  "--clean",
  "--fold-specs",
  "--remove-retired",
  "--remove-copies",
  "--module-answers",
  "--accept",
  "--force",
  "--yes",
  "-y"
]);

function validateScriptArgs(action, entry, cleanArgs) {
  for (const raw of cleanArgs) {
    if (raw.includes("\0")) {
      return `Invalid NUL byte in script argument for ${action}.`;
    }
    const flagName = raw.startsWith("--") ? raw.split("=")[0] : raw;
    if (FORBIDDEN_PINNED_FLAGS.has(flagName)) {
      return `Argument not permitted for ${action}: ${flagName} is pinned by the workspace bridge.`;
    }
    if (entry.tier === 1 && FORBIDDEN_TIER1_FLAGS.has(flagName)) {
      return `Mutating flag ${flagName} is not permitted on read-only Tier-1 action '${action}'.`;
    }
    if (action === "setup-refresh" && (flagName === "--remove-retired" || flagName === "--remove-copies")) {
      return `Flag ${flagName} is not permitted on '${action}'.`;
    }
  }
  return "";
}

function collectTicketTargetFiles(root, info, authorized, limit = 16) {
  const out = [];
  try {
    const resolved = resolveBmadConfig(info);
    const baseDir = resolved.activeInitiative
      ? resolve(resolved.outputFolder, resolved.activeInitiative)
      : resolve(resolved.outputFolder);
    if (!authorized.some((r) => isInside(r, baseDir)) || !isInsideReal(authorized, baseDir) || !isDir(baseDir)) return out;
    const stack = [{ dir: baseDir, depth: 0 }];
    while (stack.length > 0) {
      const { dir, depth } = stack.pop();
      if (depth > 8) continue;
      let entries = [];
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        const full = join(dir, e.name);
        try { if (lstatSync(full).isSymbolicLink()) continue; } catch { continue; }
        if (e.isDirectory()) {
          stack.push({ dir: full, depth: depth + 1 });
        } else if (
          e.isFile() &&
          (e.name === "tickets.toml" ||
            /(?:^plan-.*|-plan)\.md$/i.test(e.name) ||
            /^(?:story|spike|bug)-.+\.md$/i.test(e.name))
        ) {
          if (isInsideReal(authorized, full)) {
            out.push(full);
            if (limit && out.length >= limit) return out;
          }
        }
      }
    }
  } catch {}
  return out;
}

function writeSafeBackup(full) {
  const bakPath = `${full}.bak`;
  try {
    if (existsSync(bakPath) && lstatSync(bakPath).isSymbolicLink()) return;
  } catch {}
  writeFileSync(bakPath, readFileSync(full, "utf8"), "utf8");
}

function snapshotTier2Targets(root, info, authorized, action) {
  try {
    if (action.startsWith("tickets-")) {
      for (const full of collectTicketTargetFiles(root, info, authorized, 0)) {
        writeSafeBackup(full);
      }
      return;
    }
    if (action === "setup-refresh" || action === "migrate-clean") {
      for (const rel of ["_bmad/config.toml", "_bmad/custom/config.toml", "_bmad/custom/config.user.toml"]) {
        const full = resolve(root, rel);
        try {
          if (isInside(root, full) && isFile(full) && !lstatSync(full).isSymbolicLink() && isInsideReal(authorized, full)) {
            writeSafeBackup(full);
          }
        } catch {}
      }
    }
  } catch {}
}

function buildScriptInvocation(root, info, action, entry, cleanArgs) {
  const scriptPath = resolveRegistryScript(root, info, entry);
  const fallbackScriptAbs = resolve(root, entry.script);
  const resolvedOrExpected = scriptPath || fallbackScriptAbs;
  const prefixFlags = [];
  if (entry.needsProjectRootFlag) {
    prefixFlags.push("--project-root", root);
  }
  if (entry.needsSkillFlag) {
    prefixFlags.push("--skill", dirname(dirname(resolvedOrExpected)));
  }
  const fullArgs = [...prefixFlags, ...(entry.args || []), ...cleanArgs];
  const displayScript = norm(isInside(root, resolvedOrExpected) ? relative(root, resolvedOrExpected) : resolvedOrExpected);
  const formatDisplayArg = (arg) => {
    if (arg === root) return ".";
    if (isAbsolute(arg) && isInside(root, arg)) return norm(relative(root, arg)) || ".";
    return arg;
  };
  const uvRunPrefix = entry.noCache ? ["run", "--no-cache"] : ["run"];
  const commandDisplay = ["uv", ...uvRunPrefix, displayScript, ...fullArgs.map(formatDisplayArg)]
    .map((part) => (/[\s"]/g.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part))
    .join(" ");

  const authorized = resolveAuthorizedRoots(info);
  let targetPaths = [];
  if (action.startsWith("tickets-")) {
    targetPaths = collectTicketTargetFiles(root, info, authorized, 12).map((p) => norm(relative(root, p)));
    if (!targetPaths.length) targetPaths = ["_bmad-output/ (tickets.toml / plan-*.md)"];
  } else if (action === "setup-refresh" || action === "setup-status") {
    targetPaths = ["_bmad/config.toml", "_bmad/scripts/"];
  } else if (action === "migrate-clean" || action === "migrate-check") {
    const resolved = resolveBmadConfig(info);
    const diag = detectWorkspaceDiagnostics(info, { resolved });
    targetPaths = diag.v6Leftovers.length ? diag.v6Leftovers.slice(0, 12) : ["_bmad/"];
  } else {
    targetPaths = [displayScript];
  }

  return {
    scriptPath,
    uvRunPrefix,
    fullArgs,
    displayScript,
    commandDisplay,
    targetPaths
  };
}

/**
 * Guarded script bridge. Tier-1 runs directly; Tier-2 requires a `preview` token and
 * `confirmed === true`. Never spawns when uv is unavailable.
 */
export async function runBmadScriptAction(
  workspaceRoot,
  { action, args = [], mode = "execute", confirmed = false, confirmationToken = "", backup = true, timeoutMs } = {}
) {
  const entry = BMAD_SCRIPT_REGISTRY[action];
  if (!entry) return { ok: false, status: "unknown-action", action, actionId: action, error: `Unknown action: ${action}` };
  const cleanArgs = (Array.isArray(args) ? args : []).map(String);
  const argErr = validateScriptArgs(action, entry, cleanArgs);
  if (argErr) return { ok: false, status: "invalid-args", action, actionId: action, error: argErr };
  const info = resolveBmadRoots(workspaceRoot);
  const root = info.effectiveRoot;
  const token = confirmationTokenFor(root, action, cleanArgs);
  const invocation = buildScriptInvocation(root, info, action, entry, cleanArgs);
  const effectiveTimeout =
    Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Math.min(Number(timeoutMs), entry.timeoutMs || (entry.tier === 2 ? TIER2_TIMEOUT_MS : TIER1_TIMEOUT_MS))
      : entry.timeoutMs || (entry.tier === 2 ? TIER2_TIMEOUT_MS : TIER1_TIMEOUT_MS);

  if (mode === "preview") {
    const uvAvailable = await probeUvAvailability();
    return {
      ok: true,
      status: "preview",
      action,
      actionId: action,
      tier: entry.tier,
      title: entry.title || action,
      script: entry.script,
      resolvedScript: invocation.displayScript,
      scriptFound: Boolean(invocation.scriptPath),
      args: [...(entry.args || []), ...cleanArgs],
      fullArgs: invocation.fullArgs,
      commandDisplay: invocation.commandDisplay,
      cwd: norm(root),
      summary: entry.summary || entry.description,
      targetPaths: invocation.targetPaths,
      sideEffects: entry.sideEffects || [],
      externalSync: Boolean(entry.externalSync),
      backupGuaranteed: entry.tier === 2 && backup !== false,
      timeoutMs: effectiveTimeout,
      uvAvailable,
      fallbackMessage: uvAvailable ? "" : UV_FALLBACK_MESSAGE,
      confirmationToken: entry.tier === 2 ? token : undefined
    };
  }

  if (entry.tier === 2 && (confirmed !== true || confirmationToken !== token)) {
    return {
      ok: false,
      status: "confirmation-required",
      action,
      actionId: action,
      error: "Tier-2 action requires confirmed=true and the confirmationToken from preview."
    };
  }

  if (!(await probeUvAvailability())) {
    return {
      ok: false,
      status: "unavailable-uv",
      action,
      actionId: action,
      uvAvailable: false,
      fallbackMessage: UV_FALLBACK_MESSAGE,
      error: UV_FALLBACK_MESSAGE
    };
  }

  const scriptPath = invocation.scriptPath;
  if (!scriptPath) {
    return {
      ok: false,
      status: "script-missing",
      action,
      actionId: action,
      error: `Script not found: ${entry.script}`
    };
  }

  const authorized = resolveAuthorizedRoots(info);
  const run = () =>
    new Promise((done) => {
      if (entry.tier === 2 && backup !== false) {
        snapshotTier2Targets(root, info, authorized, action);
      }
      let settled = false;
      let timedOut = false;
      let stdout = "";
      let stderr = "";
      let stdoutTruncated = false;
      let stderrTruncated = false;

      const finish = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(killFallbackTimer);
        done(payload);
      };

      const appendBounded = (cur, chunk, wasTruncated) => {
        if (wasTruncated) return { text: cur, truncated: true };
        const next = cur + String(chunk);
        if (Buffer.byteLength(next, "utf8") <= MAX_SCRIPT_OUTPUT_BYTES) {
          return { text: next, truncated: false };
        }
        return {
          text: Buffer.from(next, "utf8").subarray(0, MAX_SCRIPT_OUTPUT_BYTES).toString("utf8") + "\n...[output truncated at 64KB]",
          truncated: true
        };
      };

      let child;
      let timer;
      let killFallbackTimer;
      const killProcessTree = () => {
        if (!child || !child.pid) return;
        if (process.platform === "win32") {
          try {
            execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
              windowsHide: true,
              stdio: "ignore",
              timeout: 1500
            });
          } catch {}
        } else {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {}
        }
        try { child.kill("SIGKILL"); } catch { try { child.kill(); } catch {} }
      };
      try {
        child = spawn("uv", [...invocation.uvRunPrefix, scriptPath, ...invocation.fullArgs], {
          cwd: root,
          shell: false,
          windowsHide: true,
          detached: process.platform !== "win32"
        });
      } catch (e) {
        finish({
          ok: false,
          status: "spawn-error",
          action,
          actionId: action,
          error: e instanceof Error ? e.message : String(e)
        });
        return;
      }

      if (child.stdout) {
        child.stdout.on("data", (d) => {
          const r = appendBounded(stdout, d, stdoutTruncated);
          stdout = r.text;
          stdoutTruncated = r.truncated;
        });
      }
      if (child.stderr) {
        child.stderr.on("data", (d) => {
          const r = appendBounded(stderr, d, stderrTruncated);
          stderr = r.text;
          stderrTruncated = r.truncated;
        });
      }

      timer = setTimeout(() => {
        timedOut = true;
        killProcessTree();
        killFallbackTimer = setTimeout(() => {
          finish({
            ok: false,
            status: "timeout",
            action,
            actionId: action,
            timedOut: true,
            timeoutMs: effectiveTimeout,
            exitCode: null,
            stdout,
            stderr,
            error: `Script timed out after ${effectiveTimeout}ms.`
          });
        }, 500);
      }, effectiveTimeout);

      child.on("error", (e) => {
        finish({
          ok: false,
          status: "spawn-error",
          action,
          actionId: action,
          error: e.message
        });
      });

      child.on("close", (code) => {
        if (timedOut) {
          finish({
            ok: false,
            status: "timeout",
            action,
            actionId: action,
            timedOut: true,
            timeoutMs: effectiveTimeout,
            exitCode: code,
            stdout,
            stderr,
            error: `Script timed out after ${effectiveTimeout}ms.`
          });
          return;
        }
        finish({
          ok: code === 0,
          status: code === 0 ? "ok" : "failed",
          action,
          actionId: action,
          timedOut: false,
          timeoutMs: effectiveTimeout,
          exitCode: code,
          stdout,
          stderr,
          commandDisplay: invocation.commandDisplay,
          error: code === 0 ? undefined : (stderr.trim() || `Script exited with code ${code}`)
        });
      });
    });

  return entry.tier === 2 ? withWorkspaceMutationLock(root, run) : run();
}
