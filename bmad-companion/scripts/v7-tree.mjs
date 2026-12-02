// Pure-Node BMAD v7 4-altitude fractal tree scanner, dependency resolver,
// Code Review block parser, and AD-24 plan-frontmatter reconciler (E03).
// Zero npm dependencies; bounded reads strictly within SCAN_LIMITS.

import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { basename, join, relative } from "node:path";
import { parseTomlDocument } from "./v7-catalog.mjs";

const DEFAULT_MAX_BYTES = 30 * 1024;
const LEAF_FILE_RE = /^(story|spike|bug)-(.+)\.md$/i;
const PLAN_FILE_RE = /(?:^plan-.*|-plan)\.md$/i;

/**
 * Map a ticket status to its BMAD v7 lifecycle board state (`tickets.py:61-71`).
 * `built` and `in-review` both map to `"review"` (awaiting sign-off), never `"done"`.
 */
export function statusToLifecycleState(status) {
  const s = String(status || "").toLowerCase().trim();
  if (!s || s === "draft" || s === "ready-for-dev" || s === "ready" || s === "backlog") return "backlog";
  if (s === "in-progress" || s === "active" || s === "doing" || s === "started" || s === "wip" || s === "blocked") {
    return "in-progress";
  }
  if (s === "in-review" || s === "review" || s === "testing" || s === "qa" || s === "built") return "review";
  if (["done", "complete", "completed", "passed", "verified", "closed", "shipped"].includes(s)) return "done";
  if (s === "dropped") return "dropped";
  return "backlog";
}

function readTailSafe(fullPath, maxBytes = DEFAULT_MAX_BYTES) {
  let fd;
  try {
    const st = statSync(fullPath);
    if (!st.isFile()) return "";
    if (st.size <= maxBytes) {
      return readFileSync(fullPath, "utf8");
    }
    const offset = Math.max(0, st.size - maxBytes);
    const len = st.size - offset;
    const buf = Buffer.alloc(len);
    fd = openSync(fullPath, "r");
    const bytesRead = readSync(fd, buf, 0, len, offset);
    let text = buf.subarray(0, bytesRead).toString("utf8");
    if (offset > 0) {
      const nl = text.indexOf("\n");
      if (nl >= 0) text = text.slice(nl + 1);
    }
    return text;
  } catch {
    return "";
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {}
    }
  }
}

/**
 * Parse the `## Code Review` section at the end of a `story-*-plan.md` / `plan-*.md`
 * (mirrors `.zcode/skills/bmad-code-review/step-05-present.md:31-41`).
 * When `fullPath` exceeds `maxBytes` (30KB), reads the tail of the file safely.
 */
export function parseCodeReviewBlock(planText = "", fullPath = "", maxBytes = DEFAULT_MAX_BYTES) {
  const empty = {
    hasCodeReviewSection: false,
    openCount: 0,
    decisionCount: 0,
    patchCount: 0,
    deferredCount: 0,
    items: []
  };

  let text = typeof planText === "string" ? planText : "";
  if (fullPath && existsSync(fullPath)) {
    try {
      const st = statSync(fullPath);
      if (st.size > maxBytes || !text) {
        text = readTailSafe(fullPath, maxBytes);
      }
    } catch {}
  }
  if (!text) return empty;

  const normalized = text.replace(/\r\n/g, "\n");
  const headingMatches = [...normalized.matchAll(/^##\s+Code Review\s*$/gim)];
  if (headingMatches.length === 0) return empty;

  const startHeading = headingMatches[headingMatches.length - 1];
  const afterHeading = normalized.slice(startHeading.index + startHeading[0].length);
  const nextSectionMatch = /^##\s+(?!#)/m.exec(afterHeading);
  const sectionBody = nextSectionMatch ? afterHeading.slice(0, nextSectionMatch.index) : afterHeading;

  const bulletRe = /^\s*[-*]\s+\[([ xX])\]\s+\[Review\]\[(Decision|Patch|Defer)\]\s+(.+)$/gm;
  const items = [];
  let openCount = 0;
  let decisionCount = 0;
  let patchCount = 0;
  let deferredCount = 0;

  for (const m of sectionBody.matchAll(bulletRe)) {
    const checked = m[1].toLowerCase() === "x";
    const kind = m[2].toLowerCase();
    const itemText = m[3].trim();
    let status = "open";
    if (kind === "defer") {
      status = "deferred";
      deferredCount += 1;
    } else if (checked) {
      status = "resolved";
    } else {
      openCount += 1;
      if (kind === "decision") decisionCount += 1;
      else if (kind === "patch") patchCount += 1;
    }
    items.push({ kind, checked, status, text: itemText });
  }

  return {
    hasCodeReviewSection: true,
    openCount,
    decisionCount,
    patchCount,
    deferredCount,
    items
  };
}

/**
 * Parse simple YAML frontmatter with typed booleans, numbers, arrays, and scalars
 * for v7 leaf/epic/plan files.
 */
export function parseTypedFrontmatter(markdown) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(markdown || ""));
  if (!match) return {};
  const meta = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    let val = line.slice(colon + 1).trim();
    if (!(val.startsWith('"') || val.startsWith("'"))) {
      const commentIdx = val.indexOf(" #");
      if (commentIdx >= 0) val = val.slice(0, commentIdx).trim();
    }

    if (val === "") {
      // Check for YAML indented list items (`- value`)
      const listItems = [];
      let j = i + 1;
      while (j < lines.length) {
        const sub = lines[j];
        const subTrim = sub.trim();
        if (!subTrim || subTrim.startsWith("#")) {
          j += 1;
          continue;
        }
        if (/^\s+-\s+/.test(sub)) {
          let item = subTrim.slice(1).trim();
          if ((item.startsWith('"') && item.endsWith('"')) || (item.startsWith("'") && item.endsWith("'"))) {
            item = item.slice(1, -1);
          }
          listItems.push(item);
          j += 1;
          continue;
        }
        break;
      }
      if (listItems.length > 0) {
        meta[key] = listItems;
        i = j - 1;
        continue;
      }
    }

    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (val.startsWith("[") && val.endsWith("]")) {
      val = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
        .filter(Boolean);
    } else if (val === "true") {
      val = true;
    } else if (val === "false") {
      val = false;
    }
    meta[key] = val;
  }
  return meta;
}

/**
 * Parse a `tickets.toml` document via `parseTomlDocument`, falling back safely
 * to empty arrays on malformed TOML.
 */
export function parseV7TicketsToml(tomlText) {
  const parsed = parseTomlDocument(tomlText);
  if (parsed.ok && parsed.data && typeof parsed.data === "object") {
    return {
      ok: true,
      initiatives: Array.isArray(parsed.data.initiative) ? parsed.data.initiative : [],
      epics: Array.isArray(parsed.data.epic) ? parsed.data.epic : [],
      entries: Array.isArray(parsed.data.entry) ? parsed.data.entry : []
    };
  }
  return { ok: false, initiatives: [], epics: [], entries: [], error: parsed.error };
}

function safeDirEntries(dirPath) {
  try {
    return existsSync(dirPath) ? readdirSync(dirPath, { withFileTypes: true }) : [];
  } catch {
    return [];
  }
}

/**
 * Discover all 4 BMAD v7 container altitudes under `bmadOutputDir`:
 * `program-*` (with `[[initiative]]` / `tickets/initiative-*`), `initiative-*`,
 * standalone `epic-*`, and `backlog/`.
 */
export function discoverV7Containers(bmadOutputDir, activeInitiative = "") {
  const containers = [];
  let backlogDir = null;
  if (!bmadOutputDir || !existsSync(bmadOutputDir)) {
    return { containers, backlogDir };
  }

  const active = String(activeInitiative || "").replace(/\\/g, "/").trim();
  const topEntries = safeDirEntries(bmadOutputDir);

  if (existsSync(join(bmadOutputDir, "backlog"))) {
    try {
      if (statSync(join(bmadOutputDir, "backlog")).isDirectory()) {
        backlogDir = join(bmadOutputDir, "backlog");
      }
    } catch {}
  }

  if (active && active.includes("/")) {
    const target = join(bmadOutputDir, active);
    if (existsSync(target)) {
      const parts = active.split("/");
      const progSlug = parts[0].startsWith("program-") ? parts[0] : null;
      containers.push({
        kind: "initiative",
        containerType: progSlug ? "program" : "initiative",
        programId: progSlug,
        id: active,
        filePrefix: basename(active),
        path: target
      });
    }
    return { containers, backlogDir };
  }

  for (const d of topEntries) {
    if (!d.isDirectory()) continue;
    if (active && d.name !== active) continue;

    const full = join(bmadOutputDir, d.name);
    if (d.name.startsWith("program-")) {
      const progTicketsPath = existsSync(join(full, "tickets", "tickets.toml"))
        ? join(full, "tickets", "tickets.toml")
        : join(full, "tickets.toml");
      let progToml = { initiatives: [], epics: [], entries: [] };
      if (existsSync(progTicketsPath)) {
        try {
          progToml = parseV7TicketsToml(readFileSync(progTicketsPath, "utf8"));
        } catch {}
      }

      const childMap = new Map();
      for (const ti of progToml.initiatives) {
        const slug = String(ti.slug || "").trim();
        if (!slug) continue;
        const candidateTickets = join(full, "tickets", slug);
        const candidateDirect = join(full, slug);
        const childPath = existsSync(candidateTickets)
          ? candidateTickets
          : existsSync(candidateDirect)
            ? candidateDirect
            : null;
        childMap.set(slug, {
          id: `${d.name}/tickets/${slug}`,
          slug,
          title: ti.title || slug,
          status: ti.status || "in-progress",
          covers: Array.isArray(ti.covers) ? ti.covers : [],
          path: childPath
        });
      }
      for (const sub of safeDirEntries(join(full, "tickets"))) {
        if (sub.isDirectory() && sub.name.startsWith("initiative-") && !childMap.has(sub.name)) {
          childMap.set(sub.name, {
            id: `${d.name}/tickets/${sub.name}`,
            slug: sub.name,
            title: sub.name,
            status: "in-progress",
            covers: [],
            path: join(full, "tickets", sub.name)
          });
        }
      }

      containers.push({
        kind: "program",
        containerType: "program",
        id: d.name,
        filePrefix: d.name,
        path: full,
        childInitiatives: [...childMap.values()],
        toml: progToml
      });
    } else if (d.name.startsWith("initiative-")) {
      containers.push({
        kind: "initiative",
        containerType: "initiative",
        id: d.name,
        filePrefix: d.name,
        path: full
      });
    } else if (d.name.startsWith("epic-")) {
      containers.push({
        kind: "epic",
        containerType: "epic",
        id: d.name,
        filePrefix: d.name,
        path: full
      });
    }
  }

  return { containers, backlogDir };
}

function slugifyTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isPlanFileName(name) {
  return PLAN_FILE_RE.test(String(name || ""));
}

export function isLeafFileName(name) {
  const n = String(name || "");
  return LEAF_FILE_RE.test(n) && !isPlanFileName(n);
}

/**
 * Partition files in an epic (or backlog) directory into leaf files and plan files,
 * and join each `[[entry]]` to its companion leaf and plan without emitting phantom duplicates.
 */
export function partitionEpicFiles(files, readHeaderFn) {
  const leafFiles = [];
  const planFiles = [];
  for (const f of files) {
    if (!f.name.endsWith(".md")) continue;
    const text = readHeaderFn(join(f.dir, f.name), 4000);
    const fm = parseTypedFrontmatter(text);
    const fmType = String(fm.type || "").toLowerCase();
    if (isPlanFileName(f.name)) {
      planFiles.push({ ...f, fm, text });
    } else if (isLeafFileName(f.name) || ["story", "spike", "bug"].includes(fmType)) {
      leafFiles.push({ ...f, fm, text });
    } else if (fm.ticket !== undefined && String(fm.ticket).trim() !== "") {
      planFiles.push({ ...f, fm, text });
    }
  }
  return { leafFiles, planFiles };
}

/**
 * Find the companion leaf file for a `[[entry]]` (by `fm.id` or exact `<type>-<slug>` stem).
 */
export function matchLeafForEntry(entry, leafFiles, matchedLeafKeys) {
  const entryIdStr = String(entry.id ?? "").trim();
  const entryType = String(entry.type || "story").toLowerCase();
  const titleSlug = slugifyTitle(entry.title);
  const expectedStem = titleSlug ? `${entryType}-${titleSlug}` : "";

  for (const lf of leafFiles) {
    const key = `${lf.dir}::${lf.name}`;
    if (matchedLeafKeys.has(key)) continue;
    const fmId = lf.fm?.id !== undefined && lf.fm?.id !== null ? String(lf.fm.id).trim() : "";
    if (fmId && entryIdStr && fmId === entryIdStr) {
      return lf;
    }
  }

  if (expectedStem) {
    for (const lf of leafFiles) {
      const key = `${lf.dir}::${lf.name}`;
      if (matchedLeafKeys.has(key)) continue;
      const fmId = lf.fm?.id !== undefined && lf.fm?.id !== null ? String(lf.fm.id).trim() : "";
      if (fmId) continue; // has explicit different id
      const stem = lf.name.replace(/\.md$/i, "").toLowerCase();
      if (stem === expectedStem || stem === `${expectedStem}-${entryIdStr.toLowerCase()}`) {
        return lf;
      }
    }
  }

  return null;
}

/**
 * Find the companion plan file for a `[[entry]]` (and optional matched leaf file).
 */
export function matchPlanForEntry(entry, leafCandidate, candidatePlanFiles, matchedPlanKeys, epicSpec, epicDirs) {
  const entryIdStr = String(entry.id ?? "").trim();
  const v6SlugSuffix = entry.v6_key ? String(entry.v6_key).slice(2, 16) : "";
  const leafStem = leafCandidate ? leafCandidate.name.replace(/\.md$/i, "") : "";
  const isNumericId = /^\d+$/.test(entryIdStr);

  return candidatePlanFiles.find((pf) => {
    if (matchedPlanKeys.has(`${pf.dir}::${pf.name}`)) return false;
    const fm = pf.fm || {};
    const containerStr = String(fm.container || "");
    const isInEpicFolder = epicDirs.includes(pf.dir);
    const matchesContainer = isInEpicFolder
      ? !containerStr || containerStr.endsWith(epicSpec.slug)
      : Boolean(containerStr && containerStr.endsWith(epicSpec.slug));

    const rawTicket = fm.ticket !== undefined && fm.ticket !== null ? String(fm.ticket).trim() : "";
    const ticketMatchesId =
      rawTicket !== "" &&
      (rawTicket === entryIdStr ||
        (isNumericId && /^\d+$/.test(rawTicket) && Number(rawTicket) === Number(entryIdStr)) ||
        (leafStem && rawTicket === leafStem));

    if (matchesContainer && ticketMatchesId) return true;
    if (pf.name.startsWith(`plan-${epicSpec.num}-${entryIdStr}-`)) return true;
    if (matchesContainer && pf.name.startsWith(`plan-${entryIdStr}-`)) return true;
    if (leafStem && pf.dir === leafCandidate.dir && pf.name === `${leafStem}-plan.md`) return true;
    if (v6SlugSuffix.length >= 4 && pf.name.includes(v6SlugSuffix)) return true;
    return false;
  }) || null;
}

export function normalizeAfterRefs(rawAfter) {
  if (!Array.isArray(rawAfter)) return [];
  const out = [];
  for (const item of rawAfter) {
    if (item === null || item === undefined) continue;
    if (typeof item === "object") {
      if (item.epic !== undefined) out.push({ kind: "epic", value: String(item.epic).trim(), raw: item });
      else if (item.story !== undefined) out.push({ kind: "story", value: String(item.story).trim(), raw: item });
      else if (item.id !== undefined) out.push({ kind: "any", value: String(item.id).trim(), raw: item });
      else if (item.slug !== undefined) out.push({ kind: "epic", value: String(item.slug).trim(), raw: item });
      else if (item.ref !== undefined) out.push({ kind: "any", value: String(item.ref).trim(), raw: item });
    } else {
      const s = String(item).trim();
      if (s) out.push({ kind: typeof item === "number" ? "number" : "any", value: s, raw: item });
    }
  }
  return out;
}

function isStoryPrereqMet(story) {
  return story.smartStatus === "done" || story.smartStatus === "built" || story.smartStatus === "review";
}

function isEpicPrereqMet(epic) {
  return epic.smartStatus === "done";
}

/**
 * Resolve `after` / `blocks` dependencies across epics and stories, detect cycles safely,
 * and annotate `blocks`, `waitingOn`, `isBlocked`, and `blockedReason` on each node.
 */
export function resolveDependencyGraph(epics, allStories) {
  const epicBySlug = new Map();
  const epicByNum = new Map();
  const epicByTrackerId = new Map();
  for (const e of epics) {
    if (e.slug) epicBySlug.set(e.slug, e);
    if (e.number !== undefined && e.number !== null && e.number !== "") {
      epicByNum.set(String(e.number), e);
    }
    if (e.trackerId) epicByTrackerId.set(e.trackerId.toLowerCase(), e);
    e.blocks = Array.isArray(e.blocks) ? [...e.blocks] : [];
    e.waitingOn = [];
    e.isBlocked = false;
  }

  const storyByKey = new Map();
  const storyById = new Map();
  const storyByEpicAndEntry = new Map();
  const storyByLeafStem = new Map();
  const storyByTrackerId = new Map();
  for (const s of allStories) {
    if (s.overrideKey) storyByKey.set(s.overrideKey, s);
    if (s.id) storyById.set(String(s.id), s);
    if (s.epicSlug && s.entryId !== undefined && s.entryId !== null) {
      storyByEpicAndEntry.set(`${s.epicSlug}#${String(s.entryId)}`, s);
    }
    if (s.epicSlug && s.leafStem) {
      storyByLeafStem.set(`${s.epicSlug}::${s.leafStem}`, s);
    }
    if (s.trackerId) storyByTrackerId.set(s.trackerId.toLowerCase(), s);
    s.blocks = [];
    s.waitingOn = [];
    s.isBlocked = s.smartStatus === "blocked" || Boolean(s.blockedAt);
    s.blockedReason = s.blockedReason || (s.smartStatus === "blocked" ? "Marked blocked" : "");
    s._afterKeys = [];
  }

  const resolveEpicRef = (ref) => {
    const v = ref.value;
    if (epicBySlug.has(v)) return epicBySlug.get(v);
    if (epicByNum.has(v)) return epicByNum.get(v);
    if (/^\d+$/.test(v) && epicBySlug.has(`epic-${v}`)) return epicBySlug.get(`epic-${v}`);
    if (epicByTrackerId.has(v.toLowerCase())) return epicByTrackerId.get(v.toLowerCase());
    return null;
  };

  const resolveStoryRef = (story, ref) => {
    const v = ref.value;
    if (ref.kind === "epic") {
      const ep = resolveEpicRef(ref);
      return ep ? { type: "epic", target: ep } : null;
    }
    // 1. Sibling by entryId inside same epic
    if (story.epicSlug && storyByEpicAndEntry.has(`${story.epicSlug}#${v}`)) {
      return { type: "story", target: storyByEpicAndEntry.get(`${story.epicSlug}#${v}`) };
    }
    // 2. Sibling by leaf stem
    const cleanStem = v.replace(/\.md$/i, "");
    if (story.epicSlug && storyByLeafStem.has(`${story.epicSlug}::${cleanStem}`)) {
      return { type: "story", target: storyByLeafStem.get(`${story.epicSlug}::${cleanStem}`) };
    }
    // 3. Cross-epic "epicNum.entryId"
    if (storyById.has(v)) {
      return { type: "story", target: storyById.get(v) };
    }
    const dotMatch = /^([0-9A-Za-z]+)\.([0-9A-Za-z]+)$/.exec(v);
    if (dotMatch) {
      const ep = epicByNum.get(dotMatch[1]);
      if (ep && storyByEpicAndEntry.has(`${ep.slug}#${dotMatch[2]}`)) {
        return { type: "story", target: storyByEpicAndEntry.get(`${ep.slug}#${dotMatch[2]}`) };
      }
    }
    // 4. Explicit epicSlug#id or epicSlug/id
    const slashMatch = /^([^/#]+)[/#]([0-9A-Za-z]+)$/.exec(v);
    if (slashMatch && storyByEpicAndEntry.has(`${slashMatch[1]}#${slashMatch[2]}`)) {
      return { type: "story", target: storyByEpicAndEntry.get(`${slashMatch[1]}#${slashMatch[2]}`) };
    }
    // 5. Epic slug reference
    if (epicBySlug.has(v)) {
      return { type: "epic", target: epicBySlug.get(v) };
    }
    // 6. Tracker ID
    if (storyByTrackerId.has(v.toLowerCase())) {
      return { type: "story", target: storyByTrackerId.get(v.toLowerCase()) };
    }
    if (epicByTrackerId.has(v.toLowerCase())) {
      return { type: "epic", target: epicByTrackerId.get(v.toLowerCase()) };
    }
    return null;
  };

  // Resolve epic-level gates
  for (const e of epics) {
    const refs = normalizeAfterRefs(e.after);
    const unmet = [];
    for (const ref of refs) {
      const targetEpic = resolveEpicRef(ref);
      if (targetEpic && targetEpic !== e) {
        if (!targetEpic.blocks.includes(e.slug)) targetEpic.blocks.push(e.slug);
        if (!isEpicPrereqMet(targetEpic)) {
          unmet.push(targetEpic.slug);
        }
      } else {
        const st = resolveStoryRef({ epicSlug: e.slug }, ref);
        if (st && st.type === "story") {
          if (!st.target.blocks.includes(e.slug)) st.target.blocks.push(e.slug);
          if (!isStoryPrereqMet(st.target)) unmet.push(st.target.id || st.target.key);
        }
      }
    }
    e.waitingOn = unmet;
    if (unmet.length > 0 && e.smartStatus !== "done" && e.smartStatus !== "dropped") {
      e.isBlocked = true;
    }
  }

  // Resolve story-level dependencies and propagate epic gates
  for (const s of allStories) {
    const refs = normalizeAfterRefs(s.after);
    const parentEpic = epicBySlug.get(s.epicSlug);
    const unmet = [];
    for (const ref of refs) {
      const resolved = resolveStoryRef(s, ref);
      if (!resolved) continue;
      if (resolved.type === "story" && resolved.target !== s) {
        const dep = resolved.target;
        const depLabel = dep.id || dep.key;
        const selfLabel = s.id || s.key;
        if (!dep.blocks.includes(selfLabel)) dep.blocks.push(selfLabel);
        const depNodeKey = dep.overrideKey || dep.key || dep.id;
        if (depNodeKey && !s._afterKeys.includes(depNodeKey)) s._afterKeys.push(depNodeKey);
        if (!isStoryPrereqMet(dep) && !unmet.includes(depLabel)) {
          unmet.push(depLabel);
        }
      } else if (resolved.type === "epic" && resolved.target !== parentEpic) {
        const ep = resolved.target;
        const selfLabel = s.id || s.key;
        if (!ep.blocks.includes(selfLabel)) ep.blocks.push(selfLabel);
        if (!isEpicPrereqMet(ep) && !unmet.includes(ep.slug)) {
          unmet.push(ep.slug);
        }
      }
    }
    if (parentEpic && Array.isArray(parentEpic.waitingOn) && parentEpic.waitingOn.length > 0) {
      for (const gate of parentEpic.waitingOn) {
        if (!unmet.includes(gate)) unmet.push(gate);
      }
    }
    s.waitingOn = unmet;
    if (s.smartStatus !== "done" && s.smartStatus !== "dropped") {
      if (unmet.length > 0) {
        s.isBlocked = true;
        if (!s.blockedReason) s.blockedReason = `Waiting on: ${unmet.join(", ")}`;
      }
    } else {
      s.isBlocked = false;
    }
  }

  // Safe iterative cycle detection (marks cycle edges without infinite recursion)
  const nodeMap = new Map();
  for (const s of allStories) {
    const k = s.overrideKey || s.key || s.id;
    if (k) nodeMap.set(k, s);
  }
  const color = new Map(); // 0/undef = unvisited, 1 = visiting, 2 = done
  for (const [startKey] of nodeMap) {
    if (color.get(startKey) === 2) continue;
    const stack = [{ key: startKey, idx: 0 }];
    color.set(startKey, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const node = nodeMap.get(top.key);
      const deps = node?._afterKeys || [];
      if (top.idx >= deps.length) {
        color.set(top.key, 2);
        stack.pop();
        continue;
      }
      const nextKey = deps[top.idx];
      top.idx += 1;
      const nextColor = color.get(nextKey);
      if (nextColor === 1) {
        if (node) node.hasDependencyCycle = true;
        const cycleNode = nodeMap.get(nextKey);
        if (cycleNode) cycleNode.hasDependencyCycle = true;
      } else if (!nextColor && nodeMap.has(nextKey)) {
        color.set(nextKey, 1);
        stack.push({ key: nextKey, idx: 0 });
      }
    }
  }

  for (const s of allStories) {
    delete s._afterKeys;
  }
}

/**
 * Stable topological sort of stories within an epic (or list) by `after` / `blocks`
 * dependencies, breaking any cycle gracefully in original declaration order.
 */
export function sortStoriesByDependencies(stories) {
  if (!Array.isArray(stories) || stories.length <= 1) return Array.isArray(stories) ? [...stories] : [];
  const indexByKey = new Map();
  const byId = new Map();
  const byEntry = new Map();
  const keyOf = (s, idx) => s.overrideKey || s.key || s.id || `__idx_${idx}`;

  stories.forEach((s, idx) => {
    const k = keyOf(s, idx);
    indexByKey.set(k, idx);
    if (s.id) byId.set(String(s.id), k);
    if (s.epicSlug && s.entryId !== undefined && s.entryId !== null) {
      byEntry.set(`${s.epicSlug}#${String(s.entryId)}`, k);
    }
    if (s.entryId !== undefined && s.entryId !== null) {
      byEntry.set(String(s.entryId), k);
    }
  });

  const depsOf = new Map();
  const dependentsOf = new Map();
  stories.forEach((s, idx) => {
    const k = keyOf(s, idx);
    depsOf.set(k, new Set());
    dependentsOf.set(k, new Set());
  });

  stories.forEach((s, idx) => {
    const k = keyOf(s, idx);
    for (const ref of normalizeAfterRefs(s.after)) {
      const targetKey =
        (s.epicSlug && byEntry.get(`${s.epicSlug}#${ref.value}`)) ||
        byEntry.get(ref.value) ||
        byId.get(ref.value) ||
        null;
      if (targetKey && targetKey !== k && depsOf.has(targetKey)) {
        depsOf.get(k).add(targetKey);
        dependentsOf.get(targetKey).add(k);
      }
    }
  });

  const emitted = new Set();
  const ordered = [];
  const storyByKey = new Map(stories.map((s, idx) => [keyOf(s, idx), s]));

  while (ordered.length < stories.length) {
    let picked = null;
    for (let idx = 0; idx < stories.length; idx += 1) {
      const k = keyOf(stories[idx], idx);
      if (emitted.has(k)) continue;
      if (depsOf.get(k).size === 0) {
        picked = k;
        break;
      }
    }
    // Cycle fallback: pick earliest unemitted node in original order
    if (!picked) {
      for (let idx = 0; idx < stories.length; idx += 1) {
        const k = keyOf(stories[idx], idx);
        if (!emitted.has(k)) {
          picked = k;
          break;
        }
      }
    }
    if (!picked) break;
    emitted.add(picked);
    ordered.push(storyByKey.get(picked));
    for (const depKey of dependentsOf.get(picked)) {
      depsOf.get(depKey).delete(picked);
    }
  }

  return ordered;
}

const V7_PLAN_STATUS_MAP = {
  done: "done",
  built: "built",
  review: "in-review",
  "in-review": "in-review",
  "in-progress": "in-progress",
  ready: "ready-for-dev",
  "ready-for-dev": "ready-for-dev",
  backlog: "draft",
  draft: "draft",
  blocked: "blocked",
  dropped: "dropped"
};

export function toV7PlanStatus(status) {
  const s = String(status || "").toLowerCase().trim();
  return V7_PLAN_STATUS_MAP[s] || "draft";
}

/**
 * Surgically update `status:` inside a v7 `plan-*.md` YAML frontmatter block (`AD-24`).
 * Preserves EOL, comments, unrelated keys, and Markdown body; creates `.bak` unless `makeBackup: false`.
 */
export function reconcileV7PlanFrontmatter(planFullPath, targetStatus, { dryRun = false, makeBackup = true } = {}) {
  if (!planFullPath || !existsSync(planFullPath)) {
    return { modified: false, oldStatus: null, newStatus: null };
  }
  try {
    if (lstatSync(planFullPath).isSymbolicLink()) {
      throw new Error(`Refusing to reconcile symlinked plan file: ${basename(planFullPath)}`);
    }
  } catch (err) {
    if (err.message.includes("symlinked")) throw err;
  }

  const original = readFileSync(planFullPath, "utf8");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(original);
  if (!fmMatch) {
    return { modified: false, oldStatus: null, newStatus: null };
  }

  const desired = toV7PlanStatus(targetStatus);
  const fmBody = fmMatch[1];
  const fmLines = fmBody.split(/\r?\n/);
  let statusIdx = -1;
  let oldStatusRaw = "";

  for (let i = 0; i < fmLines.length; i += 1) {
    const m = /^(\s*status\s*:\s*)(['"]?)([A-Za-z0-9_-]*)\2(\s*(?:#.*)?)$/.exec(fmLines[i]);
    if (m) {
      statusIdx = i;
      oldStatusRaw = m[3] || "unspecified";
      if (m[3].toLowerCase() === desired) {
        return { modified: false, oldStatus: oldStatusRaw, newStatus: desired };
      }
      fmLines[i] = `${m[1]}${desired}${m[4] || ""}`;
      break;
    }
  }

  if (statusIdx === -1) {
    oldStatusRaw = "unspecified";
    fmLines.push(`status: ${desired}`);
  }

  const newFrontmatter = `---${eol}${fmLines.join(eol)}${eol}---`;
  const updated = newFrontmatter + original.slice(fmMatch[0].length);

  if (!dryRun) {
    if (makeBackup) {
      const bakPath = `${planFullPath}.bak`;
      let bakSymlink = false;
      try {
        if (existsSync(bakPath) && lstatSync(bakPath).isSymbolicLink()) bakSymlink = true;
      } catch {}
      if (!bakSymlink) {
        writeFileSync(bakPath, original, "utf8");
      }
    }
    const tmpPath = `${planFullPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      writeFileSync(tmpPath, updated, "utf8");
      try {
        renameSync(tmpPath, planFullPath);
      } catch {
        writeFileSync(planFullPath, updated, "utf8");
        try { unlinkSync(tmpPath); } catch {}
      }
    } catch (err) {
      try { unlinkSync(tmpPath); } catch {}
      throw err;
    }
  }

  return {
    modified: true,
    oldStatus: oldStatusRaw,
    newStatus: desired,
    relHint: relative(process.cwd(), planFullPath).replace(/\\/g, "/")
  };
}
