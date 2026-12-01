import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  applySte100Polish,
  assessWorkflowComplexity,
  buildDefaultDiagram,
  buildDefaultVerificationData,
  buildExplainerScenesIfComplex,
  classifyFileRole,
  computeSte100Metrics,
  discoverCheapestEnabledModels,
  discoverLightweightGeminiModels,
  evaluateColdStartRhythm,
  evaluateStopRhythm,
  loadPersistedState,
  PERSONAS,
  savePersistedState,
  synthesizeHeuristicDebrief,
  withFreshnessLock
} from "./debrief-engine.mjs";
import { getFileBlobSha, resolveWorkspacePath } from "./live-repo-engine.mjs";
import { recordAttribution } from "./anti-rot-engine.mjs";

/** True only for plain JSON objects (null and arrays excluded). */
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readStdinJson() {
  try {
    const raw = readFileSync(0, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** First non-empty tool name string across snake_case and camelCase keys. */
function extractPostToolName(payload) {
  for (const name of [payload?.tool_name, payload?.toolName]) {
    if (typeof name === "string" && name) return name;
  }
  return "";
}

/**
 * First documented string file-path candidate across tool_input/toolInput
 * aliases (file_path/filePath/path). A truthy-but-empty `tool_input: {}` or a
 * non-object `tool_input` (123, "x", ["a"]) never masks a valid `toolInput`,
 * and non-string alias values are rejected here so path.resolve never sees
 * them. notebook_path/notebookPath are intentionally NOT read: NotebookEdit
 * matcher support is a deferred v1.1 candidate (epic-attribution-ledger.md),
 * so notebook payloads must stay unattributed.
 */
function extractPostToolFileCandidate(payload) {
  for (const input of [payload?.tool_input, payload?.toolInput]) {
    if (!isPlainObject(input)) continue;
    for (const key of ["file_path", "filePath", "path"]) {
      const candidate = input[key];
      if (typeof candidate === "string" && candidate.length > 0) return candidate;
    }
  }
  return null;
}

/**
 * First finite numeric exit code in a post-tool payload: nested
 * tool_response/toolResponse first, then top-level exit_code/exitCode.
 * Strings ("0"), null, false, NaN and Infinity never masquerade as a numeric
 * code, so hosts that omit exit_code cleanly fall back to the output regex.
 */
function extractBashExitCode(payload) {
  const containers = [payload?.tool_response, payload?.toolResponse, payload].filter(isPlainObject);
  for (const container of containers) {
    for (const key of ["exit_code", "exitCode"]) {
      const code = container[key];
      if (typeof code === "number" && Number.isFinite(code)) return code;
    }
  }
  return null;
}

let lifecycleFrameEmitted = false;
/** Emit the single lifecycle JSON line the host contract allows on stdout. */
function emitLifecycleFrame(line) {
  process.stdout.write(line);
  lifecycleFrameEmitted = true;
}

async function tryOptionalAiDebriefSynthesis(workspaceRoot, promptText, assistantText, touchedFiles, personaId) {
  const apiKey = process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey || (!promptText && !assistantText)) return null;
  try {
    const baseUrl = (process.env.VIBE_DEBRIEF_OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = process.env.VIBE_DEBRIEF_MODEL || "gemini-2.5-flash";
    const persona = PERSONAS.find((p) => p.id === personaId) || PERSONAS[0];

    const sys = [
      `You are the Vibe Debrief Explainer acting as persona "${persona.name}" (${persona.tagline}).`,
      "Apply 80% ASD-STE100 rules: short active sentences (<= 22 words), one topic per block, plain verbs, zero academic fluff.",
      "Classify the turn as 'bug' or 'implementation'.",
      "ALWAYS provide a `diagram` with real file/component names on nodes and numbered edges (stepNumber: 1..N).",
      "Provide `explainerScenes` ONLY if this is a COMPLEX multi-file or multi-layer workflow; otherwise return [].",
      "Return strict JSON with:",
      "{",
      '  "responseType": "bug" | "implementation",',
      '  "tldrHeadline": "1 short active sentence takeaway",',
      '  "realWorldAnalogy": "1-2 crisp sentences everyday visual analogy",',
      '  "diagram": { "diagramType": "sequence" | "flow-diff" | "subway-map" | "before-after" | "decision-tree", "title": "...", "nodes": [{ "id": "n1", "label": "...", "sublabel": "...", "role": "...", "file": "...", "risk": "low"|"medium"|"high", "status": "done"|"active"|"warning" }], "edges": [{ "from": "n1", "to": "n2", "stepNumber": 1, "label": "...", "risk": "low"|"medium"|"high" }] },',
      '  "bugReport": { "cause": "...", "plan": "...", "succeeded": "yes"|"partial"|"no", "successSummary": "...", "consequences": "..." },',
      '  "implementationReport": { "objective": "...", "planAndWhy": "...", "result": "...", "consequences": "..." },',
      '  "proofClaims": [{ "claim": "...", "evidence": "...", "status": "verified"|"inferred"|"unverified" }],',
      '  "uncertaintyAudit": [{ "area": "...", "reason": "Where this explanation or diagram is least certain", "riskLevel": "low"|"medium"|"high" }],',
      '  "verificationChecklist": [{ "id": "chk-1", "text": "Actionable human check", "source": "...", "risk": "low"|"medium"|"high", "checked": false }],',
      '  "explainerScenes": [{ "id": "scene-1", "durationSec": 7, "title": "...", "visualType": "highlight-start"|"pulse-flow"|"highlight-end"|"audit-warning", "highlightNodeIds": ["n1"], "callout": "...", "narration": "..." }],',
      '  "lessonsLearned": [{ "slug": "short-kebab-slug", "title": "1-line rule", "summary": "...", "why": "...", "howToApply": "...", "memoryType": "feedback"|"project" }]',
      "}"
    ].join("\n");

    const res = await fetch(`${baseUrl}/chat/completions`, {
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
          {
            role: "user",
            content: JSON.stringify({
              persona: persona.id,
              touchedFiles,
              userPrompt: String(promptText || "").slice(0, 1500),
              assistantResponse: String(assistantText || "").slice(0, 3000)
            })
          }
        ],
        temperature: 0.2
      }),
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function main() {
  const mode = process.argv[2] || "session-start";
  const payload = readStdinJson();
  // Only a genuine string cwd may reach path.resolve; any other shape falls
  // through to the env fallback chain exactly like an absent cwd.
  const payloadCwd = typeof payload.cwd === "string" ? payload.cwd : "";
  const workspaceRoot = resolve(
    payloadCwd ||
      process.env.ZCODE_PROJECT_DIR ||
      process.env.CLAUDE_PROJECT_DIR ||
      process.cwd()
  );

  if (mode === "session-start") {
    const state = loadPersistedState(workspaceRoot);
    const coldStart = evaluateColdStartRhythm(workspaceRoot, state);
    savePersistedState(workspaceRoot, {
      lastSessionAt: coldStart.lastSessionAt,
      ...(coldStart.triggered
        ? { rhythm: coldStart.rhythm, resumeRecap: coldStart.resumeRecap }
        : {})
    });
    const cheapestCandidate =
      (state.preferredModel && state.preferredModel !== "auto-cheapest" ? state.preferredModel : null) ||
      discoverCheapestEnabledModels()[0]?.id ||
      "new-provider/gemini-3.8-flash";

    const additionalContext = [
      `[Vibe Debrief v0.4.0 — VibeCompass Calm HUD Active]`,
      `Quiet-by-Default Rhythm: Stay quiet on routine turns. Do not auto-publish after routine single-file edits or repeat chat prose.`,
      `Publish only at Milestone Checkpoints (\`moment: "milestone"\`, with \`scopeSummary\` and \`touchedFiles\`), Cold-Start recaps (\`moment: "cold-start"\`), or explicit user-pull requests (\`moment: "user-pull"\`).`,
      `Plain-Copy Rule: Write short active sentences (<= 22 words) with concrete verbs and real \`<file>:<line>\` / symbol anchors untouched.`,
      `Cost-Aware Smart Action Rule: Preferred lightweight model for user-pulled refresh tasks is \`${cheapestCandidate}\`. Never spend expensive flagship models (\`opus\` / \`sonnet\`) on simple summarization tasks when \`CreateSession\` can delegate them to \`${cheapestCandidate}\`.`,
      `- Memory Rule: Whenever the user confirms a Lesson Learned (in chat or via the panel), persist it via \`vibe_debrief_confirm_lesson\`.`
    ].join("\n");

    emitLifecycleFrame(JSON.stringify({ additionalContext }) + "\n");
    return;
  }

  if (mode === "user-prompt") {
    let promptText = payload.prompt || payload.user_prompt || "";
    if (!promptText && payload.transcript_path) {
      try {
        const lines = readFileSync(payload.transcript_path, "utf8").trim().split(/\r?\n/);
        const last = JSON.parse(lines[lines.length - 1] || "{}");
        promptText = last?.message?.content?.[0]?.text || "";
      } catch {}
    }

    savePersistedState(workspaceRoot, {
      lastUserPrompt: String(promptText || "").slice(0, 4000),
      lastUserPromptAt: new Date().toISOString(),
      lastSessionAt: new Date().toISOString(),
      recentTouchedFiles: [],
      lastCommandExitZero: null,
      agentPublishedThisTurn: false
    });

    if (String(promptText || "").includes("[Vibe Debrief — Clarify]")) {
      const state = loadPersistedState(workspaceRoot);
      const cheapestModels = discoverCheapestEnabledModels();
      const modelMatch = String(promptText).match(/\(model:\s*`([^`]+)`\)/);
      const specifiedModel = modelMatch ? modelMatch[1] : null;
      const targetModel =
        specifiedModel ||
        (state.preferredModel && state.preferredModel !== "auto-cheapest" ? state.preferredModel : null) ||
        cheapestModels[0]?.id ||
        "active-session";

      const delegationInstructions =
        targetModel === "active-session"
          ? "Call `vibe_debrief_publish` directly now using the active session model with `moment: \"user-pull\"` and an honest plain-language explanation grounded in real files (never fabricate verified claims)."
          : [
              `Delegate clarification to model \`${targetModel}\`:`,
              `1. If the current session is already running on \`${targetModel}\`, call \`vibe_debrief_publish\` directly now with \`moment: "user-pull"\`.`,
              `2. Otherwise, load \`ListProjects\` and \`CreateSession\` via \`LocalToolSearch\` (\`select:ListProjects,CreateSession\`), call \`ListProjects\`, and call \`CreateSession({ project, model: "${targetModel}", prompt })\` (DO NOT call \`OpenSession\`) passing the last turn context and instructing that session to call \`vibe_debrief_publish\` with \`moment: "user-pull"\`, short active plain-language sentences, real file/symbol anchors, and an optional \`diagram\` if it clarifies the flow.`
            ].join("\n");

      const additionalContext = [
        "MANDATORY COST-AWARE ACTION FOR [Vibe Debrief — Clarify]:",
        "The user clicked 'Clarify' in the right-side Vibe Debrief panel due to low heuristic confidence.",
        delegationInstructions
      ].join("\n");

      emitLifecycleFrame(JSON.stringify({ additionalContext }) + "\n");
      return;
    }

    if (String(promptText || "").includes("[Vibe Debrief — Deep Refresh]")) {
      const state = loadPersistedState(workspaceRoot);
      const cheapestModels = discoverCheapestEnabledModels();
      const modelMatch =
        String(promptText).match(/\(default:\s*`([^`]+)`\)/) ||
        String(promptText).match(/\(model:\s*`([^`]+)`\)/);
      const specifiedModel = modelMatch ? modelMatch[1] : null;
      const targetModel =
        specifiedModel ||
        (state.preferredModel && state.preferredModel !== "auto-cheapest" ? state.preferredModel : null) ||
        cheapestModels[0]?.id ||
        "new-provider/gemini-3.8-flash";
      const additionalContext = [
        "MANDATORY COST-AWARE ACTION FOR [Vibe Debrief — Deep Refresh]:",
        "The user clicked 'AI Explain' in the right-side VibeCompass panel.",
        `Delegate the plain-language explanation pass to the lightweight model specified in the message (default: \`${targetModel}\`) via a background \`CreateSession\` call (DO NOT call \`OpenSession\`):`,
        "1. If the current session is already running on a lightweight model, call `vibe_debrief_publish` directly with `moment: \"user-pull\"`.",
        `2. Otherwise, load \`ListProjects\` and \`CreateSession\` via \`LocalToolSearch\` (\`select:ListProjects,CreateSession\`), call \`ListProjects\`, and call \`CreateSession({ project, model: "<chosen-model>", prompt })\` passing the last turn context (${String(state.lastUserPrompt || "").slice(0, 300)}) and instructing that lightweight session to call \`vibe_debrief_publish\` with \`moment: "user-pull"\`, short active plain-language sentences, real file/symbol anchors, and an optional \`diagram\` when helpful.`
      ].join("\n");
      emitLifecycleFrame(JSON.stringify({ additionalContext }) + "\n");
      return;
    }

    emitLifecycleFrame("{}\n");
    return;
  }

  if (mode === "post-tool") {
    const state = loadPersistedState(workspaceRoot);
    const touched = new Set(state.recentTouchedFiles || []);
    const toolName = extractPostToolName(payload);
    const fileCandidate = extractPostToolFileCandidate(payload);
    // Shared containment (Epic 8.1 helper): rejects absolute/cross-drive/UNC/
    // `..`-escaping candidates (hook payloads carry absolute tool_input paths,
    // hence allowAbsolute) and accepts `..`-prefixed in-repo names, normalized
    // to forward slashes. Both consumers below — recentTouchedFiles and the
    // attribution ledger — share this one contained path. Candidates that are
    // missing or non-string are rejected by extractPostToolFileCandidate
    // before resolveWorkspacePath is ever called.
    const fileRel = fileCandidate
      ? resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })?.rel || null
      : null;
    if (fileRel) touched.add(fileRel);
    let lastCommandExitZero = state.lastCommandExitZero;
    if (toolName === "Bash") {
      // Honest classification (Story 11.4): a finite numeric exit_code decides
      // success/failure BEFORE the output regex, so a successful command whose
      // stdout merely mentions "error" (e.g. "error: 0 problems") is not
      // falsely marked failed and a quiet failure is not marked passed. Hosts
      // that omit exit_code (or send a non-numeric one) keep the old
      // /error|failed|exception/i (minus /0 error/i) heuristic.
      const exitCode = extractBashExitCode(payload);
      if (exitCode !== null) {
        lastCommandExitZero = exitCode === 0;
      } else {
        const out = JSON.stringify(payload?.tool_response ?? payload?.toolResponse ?? "");
        if (/error|failed|exception/i.test(out) && !/0 error/i.test(out)) {
          lastCommandExitZero = false;
        } else {
          lastCommandExitZero = true;
        }
      }
    }
    savePersistedState(workspaceRoot, {
      recentTouchedFiles: [...touched].slice(-15),
      lastCommandExitZero
    });

    // Wave 2: Hook-Window Attribution Ledger — record AI writes for provenance tracking.
    // Only Edit and Write record source:"ai" entries (the hooks.json PostToolUse
    // matcher already filters to Edit|Write|Bash).
    //
    // Known v1 boundary, documented rather than silently misclassified:
    // Bash-driven file writes (sed -i, shell redirects, git checkout,
    // formatters) carry no file path in the hooks.json Bash payload, so they
    // never reach this ledger and classifyEdit() honestly reports them as
    // "human". Command text is never parsed to guess paths. Extending the
    // matcher to MultiEdit/NotebookEdit is a deferred v1.1 candidate recorded
    // in epic-attribution-ledger.md; notebook paths (notebook_path/notebookPath)
    // are therefore also deliberately ignored by extractPostToolFileCandidate.
    if (fileRel && (toolName === "Edit" || toolName === "Write")) {
      try {
        const blobSha = getFileBlobSha(workspaceRoot, fileRel);
        if (blobSha) {
          recordAttribution(workspaceRoot, {
            relPath: fileRel,
            blobSha,
            timestampMs: Date.now(),
            source: "ai"
          });
        }
      } catch { /* attribution ledger is best-effort; never fail the hook */ }
    }

    emitLifecycleFrame("{}\n");
    return;
  }

  if (mode === "stop") {
    const state = loadPersistedState(workspaceRoot);
    const assistantMsg = String(payload.last_assistant_message || payload.responseText || "").slice(0, 8000);
    const nextTurnCount = (state.turnCount || 0) + 1;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const stopDecision = evaluateStopRhythm(workspaceRoot, state, {
      nextTurnCount,
      nowMs
    });

    if (!stopDecision.shouldSynthesize) {
      savePersistedState(workspaceRoot, {
        lastAssistantMessage: assistantMsg,
        turnCount: nextTurnCount,
        agentPublishedThisTurn: false,
        lastSessionAt: nowIso,
        rhythm: stopDecision.rhythm,
        ...stopDecision.resumeRecapPatch
      });
      emitLifecycleFrame("{}\n");
      return;
    }

    const steOn = state.ste100Enabled !== false;
    const polish = (txt) => (steOn ? applySte100Polish(txt) : String(txt || "").trim());
    const touchedRaw = state.recentTouchedFiles || [];
    const classifiedTouched = touchedRaw.map(classifyFileRole);

    const heuristic = synthesizeHeuristicDebrief({
      workspaceRoot,
      userPrompt: state.lastUserPrompt,
      assistantMessage: assistantMsg,
      touchedFiles: touchedRaw,
      lastCommandExitZero: state.lastCommandExitZero,
      persona: state.activePersona || "vibe-mentor",
      ste100Enabled: steOn
    });

    const aiSynth = await tryOptionalAiDebriefSynthesis(
      workspaceRoot,
      state.lastUserPrompt,
      assistantMsg,
      touchedRaw,
      state.activePersona || "vibe-mentor"
    );

    let finalDebrief = heuristic;
    if (aiSynth) {
      const mergedDraft = {
        ...heuristic,
        responseType: aiSynth.responseType === "bug" ? "bug" : aiSynth.responseType === "implementation" ? "implementation" : heuristic.responseType,
        tldrHeadline: polish(aiSynth.tldrHeadline || heuristic.tldrHeadline),
        realWorldAnalogy: polish(aiSynth.realWorldAnalogy || heuristic.realWorldAnalogy),
        bugReport: {
          ...heuristic.bugReport,
          ...(aiSynth.bugReport || {})
        },
        implementationReport: {
          ...heuristic.implementationReport,
          ...(aiSynth.implementationReport || {})
        },
        lessonsLearned:
          Array.isArray(aiSynth.lessonsLearned) && aiSynth.lessonsLearned.length > 0
            ? aiSynth.lessonsLearned.map((l, idx) => ({
                id: `lesson-${Date.now()}-${idx}`,
                slug: l.slug || `lesson-${idx + 1}`,
                title: polish(l.title || "Key Takeaway"),
                summary: polish(l.summary || l.title || ""),
                why: polish(l.why || "Saves debugging time across vibe-coded projects."),
                howToApply: polish(l.howToApply || "Apply in future turns."),
                memoryType: l.memoryType === "project" ? "project" : "feedback",
                confirmed: false
              }))
            : heuristic.lessonsLearned,
        touchedFiles: classifiedTouched
      };

      const diagram = buildDefaultDiagram(mergedDraft, aiSynth.diagram);
      const complexity = assessWorkflowComplexity({
        touchedFiles: classifiedTouched,
        diagram,
        assistantMessage: assistantMsg,
        userPrompt: state.lastUserPrompt
      });
      const verDefaults = buildDefaultVerificationData(mergedDraft, classifiedTouched, state.lastCommandExitZero);

      const proofClaims =
        Array.isArray(aiSynth.proofClaims) && aiSynth.proofClaims.length > 0
          ? aiSynth.proofClaims.slice(0, 3)
          : verDefaults.proofClaims;
      const uncertaintyAudit =
        Array.isArray(aiSynth.uncertaintyAudit) && aiSynth.uncertaintyAudit.length > 0
          ? aiSynth.uncertaintyAudit.slice(0, 3)
          : verDefaults.uncertaintyAudit;
      const verificationChecklist =
        Array.isArray(aiSynth.verificationChecklist) && aiSynth.verificationChecklist.length > 0
          ? aiSynth.verificationChecklist.slice(0, 4)
          : verDefaults.verificationChecklist;

      const explainerScenes =
        complexity.level === "complex"
          ? Array.isArray(aiSynth.explainerScenes) && aiSynth.explainerScenes.length > 0
            ? aiSynth.explainerScenes
            : buildExplainerScenesIfComplex({ ...mergedDraft, diagram, uncertaintyAudit }, complexity, false)
          : [];

      finalDebrief = {
        ...mergedDraft,
        diagram,
        complexity,
        proofClaims,
        uncertaintyAudit,
        verificationChecklist,
        explainerScenes
      };
      finalDebrief.ste100Metrics = computeSte100Metrics(finalDebrief);
    }

    finalDebrief = withFreshnessLock(workspaceRoot, finalDebrief);

    const prevHistory = Array.isArray(state.history) ? state.history : [];
    savePersistedState(workspaceRoot, {
      lastAssistantMessage: assistantMsg,
      turnCount: nextTurnCount,
      agentPublishedThisTurn: false,
      lastSessionAt: nowIso,
      rhythm: stopDecision.rhythm,
      ...stopDecision.resumeRecapPatch,
      currentDebrief: finalDebrief,
      history: [finalDebrief, ...prevHistory.filter((h) => h.id !== finalDebrief.id)].slice(0, 15)
    });

    emitLifecycleFrame("{}\n");
    return;
  }

  emitLifecycleFrame("{}\n");
}

// Top-level guard: a rejection escaping main() must never become an unhandled
// rejection. Diagnose on stderr, emit the fallback frame only when nothing was
// emitted yet, and honor the exit-0 hook contract without process.exit()
// (which can truncate pending stdout writes on Windows pipes).
main().catch((error) => {
  try {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`vibe-debrief hook error: ${message}\n`);
  } catch {
    // stderr is best-effort; never let it mask the lifecycle frame.
  }
  if (!lifecycleFrameEmitted) {
    emitLifecycleFrame("{}\n");
  }
  process.exitCode = 0;
});
