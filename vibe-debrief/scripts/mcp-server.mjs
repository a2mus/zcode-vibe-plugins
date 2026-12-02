import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  acknowledgeRhythmSignal,
  answerSideChannelQuestion,
  applySte100Polish,
  assessWorkflowComplexity,
  buildCuratorStory,
  buildDefaultDiagram,
  buildDefaultVerificationData,
  buildExplainerScenesForDebrief,
  buildExplainerScenesIfComplex,
  buildFullPanelState,
  CALM_HUD_PUBLISH_CONTRACT,
  classifyFileRole,
  computeSte100Metrics,
  confirmAndSaveLessonToZCodeMemory,
  ensureDebriefEnriched,
  evaluatePublishRhythm,
  loadPersistedState,
  normalizeMutedStudyConcepts,
  PERSONAS,
  savePersistedState,
  saveStandaloneHtmlArtifact,
  toggleMutedStudyConcept,
  withFreshnessLock
} from "./debrief-engine.mjs";
import {
  getFileBlobSha,
  computeFreshnessLock,
  detectFileChanges,
  resolveWorkspacePath
} from "./live-repo-engine.mjs";
import {
  loadIndexCache,
  loadAtlasState,
  computeLitVsFogged,
  buildHotRing,
  detectReuseAndRegrets,
  computeBlastRadius,
  loadActiveGuardrails,
  checkGuardrailAnchors,
  saveGuardrailRule,
  recordImmuneTolerance,
  autoClearFog,
  checkImmuneTolerance,
  hashStructuralPair,
  synthesizeGuardrailRule,
  extractLitBlobShas
} from "./anti-rot-engine.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..");
const PANEL_HTML_PATH = join(PLUGIN_ROOT, "assets", "panel.html");
const PANEL_URI = "ui://vibe-debrief/panel.html";
const SURFACE_ID = "vibe-debrief";
const HTML_MIME = "text/html;profile=mcp-app";

function getWorkspaceRoot() {
  return resolve(
    process.env.ZCODE_WORKSPACE_ROOT ||
      process.env.ZCODE_PROJECT_DIR ||
      process.env.CLAUDE_PROJECT_DIR ||
      process.cwd()
  );
}

function formatDebriefMarkdown(panelState) {
  const d = panelState.currentDebrief || {};
  const personaObj = PERSONAS.find((p) => p.id === (d.persona || panelState.activePersona)) || PERSONAS[0];
  const isBug = d.responseType === "bug";
  const metrics = d.ste100Metrics || {};
  const complexity = d.complexity || { level: "simple" };
  const freshness = d.freshness || panelState.freshness || {};
  let freshnessText = "Live";
  if (freshness.status === "stale") {
    const changed = Array.isArray(freshness.changed) ? freshness.changed : [];
    const headChanged = Boolean(freshness.headChanged);
    if (changed.length === 0 && !headChanged) {
      // Digest-only drift (e.g. an unborn-HEAD lock meeting its first commit):
      // "Edited on disk" would dangle with an empty file list.
      freshnessText = "Out of date since render";
    } else {
      let text = "Edited on disk since render: ";
      if (changed.length > 0) {
        text += changed.slice(0, 5).join(", ");
        if (changed.length > 5) text += " …";
      }
      if (headChanged) {
        text += (changed.length > 0 ? " · " : "") + "HEAD moved";
      }
      freshnessText = text;
    }
  } else if (freshness.status === "degraded") {
    const reason = freshness.reason || "unknown";
    const detail = freshness.detail ? `: ${freshness.detail}` : "";
    freshnessText = `Cannot verify freshness (${reason})${detail}`;
  }

  const lines = [
    `# Vibe Debrief (${isBug ? "🐛 Bug / Error Fix" : "🚀 Implementation"}) — ${personaObj.badge}`,
    ``,
    `> **TL;DR:** ${d.tldrHeadline || "Visual summary ready."}`,
    `> **💡 Picture It Like This:** ${d.realWorldAnalogy || ""}`,
    `> **📖 Clarity:** \`${metrics.grade || "STE-80"} (${metrics.score || 85}%)\` · ~${metrics.estimatedReadSeconds || 30}s read · **Complexity:** \`${complexity.level}\``,
    `> **Freshness:** ${freshnessText}`,
    ``
  ];

  const diagram = d.diagram;
  if (diagram && Array.isArray(diagram.nodes) && diagram.nodes.length > 0) {
    lines.push(`## 🗺️ Diagram: ${diagram.title || "Flow"} (${diagram.diagramType || "architecture"})`);
    const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));
    if (Array.isArray(diagram.edges) && diagram.edges.length > 0) {
      for (const e of diagram.edges) {
        const fromLabel = nodeMap.get(e.from)?.label || e.from;
        const toLabel = nodeMap.get(e.to)?.label || e.to;
        lines.push(`${e.stepNumber}. **${fromLabel}** → **${toLabel}** *(${e.label || "flows to"})*`);
      }
    } else {
      lines.push(diagram.nodes.map((n) => `**${n.label}**`).join(" → "));
    }
    lines.push(``);
  }

  if (isBug) {
    const b = d.bugReport || {};
    lines.push(
      `## 1. 🔴 What Was the Cause?`,
      `${b.cause || "N/A"}`,
      ``,
      `## 2. 🛠️ What Was the Plan to Fix It?`,
      `${b.plan || "N/A"}`,
      ``,
      `## 3. ✅ Did It Succeed?`,
      `**Status:** \`${(b.succeeded || "yes").toUpperCase()}\` — ${b.successSummary || "N/A"}`
    );
  } else {
    const imp = d.implementationReport || {};
    lines.push(
      `## 1. 🎯 Objective & Why It Matters`,
      `${imp.objective || "N/A"}`,
      ``,
      `## 2. 🧭 Plan & Why This Way`,
      `${imp.planAndWhy || "N/A"}`,
      ``,
      `## 3. 🏆 Result`,
      `${imp.result || "N/A"}`
    );
  }

  if (Array.isArray(d.proofClaims) && d.proofClaims.length > 0) {
    lines.push(``, `**Proof & Claims:**`);
    for (const p of d.proofClaims) {
      lines.push(`- ${p.status === "verified" ? "✅" : p.status === "unverified" ? "❌" : "ℹ️"} ${p.claim} *(${p.evidence})*`);
    }
  }
  lines.push(``);

  const consequencesText = isBug ? d.bugReport?.consequences : d.implementationReport?.consequences;
  lines.push(`## 4. 🌊 Consequences & What to Double-Check`, `${consequencesText || "N/A"}`);

  if (Array.isArray(d.uncertaintyAudit) && d.uncertaintyAudit.length > 0) {
    lines.push(``, `**⚠️ Least Certain / Watch Out:**`);
    for (const u of d.uncertaintyAudit) {
      lines.push(`- \`${String(u.riskLevel || "medium").toUpperCase()}\` **${u.area}:** ${u.reason}`);
    }
  }

  if (Array.isArray(d.verificationChecklist) && d.verificationChecklist.length > 0) {
    lines.push(``, `**☑️ Quick Verify Checklist:**`);
    for (const c of d.verificationChecklist) {
      lines.push(`- [${c.checked ? "x" : " "}] ${c.text} *(${c.source})*`);
    }
  }
  lines.push(``);

  const lessons = Array.isArray(d.lessonsLearned) ? d.lessonsLearned : [];
  if (lessons.length > 0) {
    lines.push(`## 5. 🧠 Lessons Learned (Confirm → ZCode Memory)`);
    for (const l of lessons) {
      lines.push(
        `- **${l.title}** ${l.confirmed ? "✅ *(Saved to ZCode Memory)*" : "⏳ *(Click Confirm in Panel to Save)*"}\n  - ${l.summary}\n  - **Why:** ${l.why}\n  - **How to apply:** ${l.howToApply}`
      );
    }
  }

  return lines.join("\n");
}

const TOOLS = [
  {
    name: "vibe_debrief_open",
    description:
      "Open the VibeCompass right-side panel showing the zero-setup Day-1 repo overview, live freshness status, and the three plain-language actions.",
    inputSchema: {
      type: "object",
      properties: {
        persona: {
          type: "string",
          enum: ["vibe-mentor", "visual-mapper", "indie-founder", "eli5-storyteller"],
          description: "Legacy optional parameter kept for schema compatibility; ignored by the Calm HUD."
        },
        responseType: {
          type: "string",
          enum: ["bug", "implementation"],
          description: "Optional view hint ('bug' or 'implementation') kept for backward compatibility."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      },
      "openai/ui": { preferredModelDisplayMode: "fullscreen" }
    }
  },
  {
    name: "vibe_debrief_get_state",
    description:
      "Get the current VibeCompass right-side panel state, including repo overview, freshness lock against git/disk, quiet-by-default rhythm signals, cold-start resume recap, turn history, and saved ZCode Memory lessons.",
    inputSchema: {
      type: "object",
      properties: {
        refresh: {
          type: "boolean",
          description: "Whether to reload the persisted state from disk."
        },
        acknowledgeSignal: {
          type: "boolean",
          description: "When true, consume and clear the active milestone or cold-start rhythm signal."
        },
        signalId: {
          type: "string",
          description: "Optional signal id guard when acknowledging an active rhythm signal."
        },
        curatorTarget: {
          description:
            "Optional file, symbol, node/edge, or recent-change target to derive a bounded 3-beat curator story for.",
          oneOf: [
            { type: "string" },
            {
              type: "object",
              properties: {
                kind: { type: "string" },
                id: { type: "string" },
                filePath: { type: "string" },
                path: { type: "string" },
                symbol: { type: "string" },
                line: { type: "integer" },
                anchorRef: { type: "string" },
                commitHash: { type: "string" },
                subject: { type: "string" }
              },
              additionalProperties: true
            }
          ]
        },
        explainRequest: {
          description:
            "Optional isolated side-channel explanation request scoped strictly to one artifact (file, symbol, node, edge, recent-change, or on-click ai-reply) without touching main-thread state.",
          type: "object",
          properties: {
            mode: { type: "string", enum: ["ask", "resolve-scope", "history"] },
            question: { type: "string" },
            timeoutMs: { type: "integer" },
            persistHistory: { type: "boolean" },
            scope: {
              oneOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    schemaVersion: { type: "integer" },
                    source: { type: ["string", "null"] },
                    scopeKind: { type: ["string", "null"] },
                    kind: { type: ["string", "null"] },
                    filePath: { type: ["string", "null"] },
                    path: { type: ["string", "null"] },
                    file: { type: ["string", "null"] },
                    symbol: { type: ["string", "null"] },
                    line: { type: ["integer", "null"] },
                    anchorRef: { type: ["string", "null"] },
                    cardId: { type: ["string", "null"] },
                    commitHash: { type: ["string", "null"] },
                    subject: { type: ["string", "null"] },
                    title: { type: ["string", "null"] },
                    quote: { type: ["string", "null"] },
                    useLastAssistantMessage: { type: "boolean" }
                  },
                  additionalProperties: true
                }
              ]
            }
          },
          additionalProperties: false
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_publish",
    description:
      "Publish a plain-language update to the VibeCompass right-side panel. Quiet by default on routine turns; pass moment='milestone' (or milestone=true) at multi-file checkpoints, moment='cold-start' for session recaps, or moment='user-pull' when the user explicitly asks for an explanation.",
    inputSchema: {
      type: "object",
      properties: {
        responseType: {
          type: "string",
          enum: ["bug", "implementation"],
          description: "Choose 'bug' for bug/error fixes, or 'implementation' for features/changes/refactors."
        },
        moment: {
          type: "string",
          enum: ["routine", "milestone", "cold-start", "user-pull"],
          description: "Rhythm moment for this publish. 'routine' (default) and 'user-pull' keep the Calm HUD quiet; 'milestone' and 'cold-start' surface at most one calm non-blocking banner or recap."
        },
        milestone: {
          type: "boolean",
          description: "Shorthand flag equivalent to moment='milestone' when true."
        },
        scopeSummary: {
          type: "string",
          description: "Plain one-line scope summary for the milestone banner (for example: '3 files updated in auth')."
        },
        touchedFiles: {
          type: "array",
          description: "Optional list of workspace-relative file paths (or { path } objects) changed in this milestone. Escaping paths and .zcode/ entries are ignored.",
          items: {
            oneOf: [
              { type: "string" },
              {
                type: "object",
                properties: {
                  path: { type: "string" },
                  file: { type: "string" }
                }
              }
            ]
          }
        },
        persona: {
          type: "string",
          enum: ["vibe-mentor", "visual-mapper", "indie-founder", "eli5-storyteller"],
          description: "Legacy schema-compatible field; ignored by the Calm HUD."
        },
        ste100Mode: {
          type: "boolean",
          description: "Apply 80% ASD-STE100 clarity tightening (default: true)."
        },
        tldrHeadline: {
          type: "string",
          description: "1 short active sentence (<= 22 words) summarizing the takeaway in plain language."
        },
        realWorldAnalogy: {
          type: "string",
          description: "1–2 crisp sentences offering a concrete everyday analogy."
        },
        verdict: {
          type: "string",
          enum: ["Solved", "Built", "Explained", "Blocked", "Planned"],
          description: "Optional OQ-5 verdict pill (Solved, Built, Explained, Blocked, Planned)."
        },
        minimalMode: {
          type: "boolean",
          description: "Optional OQ-5 minimal mode flag for short trivial turns."
        },
        heuristicConfidence: {
          type: "number",
          description: "Optional heuristic confidence score (0.0 to 1.0)."
        },
        rawQuote: {
          type: "string",
          description: "Optional raw snippet quote (<= 280 chars) for unclear turns."
        },
        xray: {
          type: "object",
          description: "Optional dual-coded X-Ray raw unescaped plain and tech representations.",
          properties: {
            plain: {
              type: "object",
              properties: {
                headline: { type: "string" },
                summaryBullets: { type: "array", items: { type: "string" } }
              }
            },
            tech: {
              type: "object",
              properties: {
                headline: { type: "string" },
                summaryBullets: { type: "array", items: { type: "string" } },
                symbols: { type: "array", items: { type: "string" } },
                paths: { type: "array", items: { type: "string" } },
                commands: { type: "array", items: { type: "string" } },
                exitCodes: { type: "array", items: { type: "number" } },
                proofLines: { type: "array", items: { type: "string" } }
              }
            }
          }
        },
        waitingOnYou: {
          type: "object",
          description: "Optional 5-state Waiting On You radar status and action chips.",
          properties: {
            state: { type: "string", enum: ["choice", "action", "reply", "blocked", "none"] },
            label: { type: "string" },
            prompt: { type: "string" },
            allowInlineReply: { type: "boolean" },
            chips: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  key: { type: "string" },
                  label: { type: "string" },
                  techLabel: { type: "string" },
                  messagePrompt: { type: "string" },
                  primary: { type: "boolean" }
                },
                required: ["label"]
              }
            }
          }
        },
        choices: {
          type: "array",
          description: "Optional architectural choice options with trade-offs.",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              key: { type: "string" },
              title: { type: "string" },
              plainSubtext: { type: "string" },
              techSubtext: { type: "string" },
              messagePrompt: { type: "string" },
              picked: { type: "boolean" },
              tradeOffs: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    score: { type: "number" }
                  },
                  required: ["label", "score"]
                }
              }
            },
            required: ["title"]
          }
        },
        diagram: {
          type: "object",
          description: "Required on every response: structured node-and-arrow diagram using real component/file names and numbered edges.",
          properties: {
            diagramType: {
              type: "string",
              enum: ["architecture", "sequence", "state-flow", "cause-effect", "flow-diff", "subway-map", "before-after", "decision-tree"]
            },
            grammar: {
              type: "string",
              enum: ["architecture", "sequence", "state-flow", "cause-effect", "flow-diff", "subway-map", "before-after", "decision-tree"]
            },
            title: { type: "string" },
            techTitle: { type: "string" },
            viewBoxWidth: { type: "number" },
            groups: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  label: { type: "string" },
                  lane: { type: "string" }
                }
              }
            },
            nodes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  label: { type: "string" },
                  sublabel: { type: "string" },
                  techLabel: { type: "string" },
                  role: { type: "string" },
                  file: { type: "string" },
                  risk: { type: "string", enum: ["low", "medium", "high"] },
                  status: { type: "string", enum: ["done", "active", "pending", "warning"] },
                  lane: { type: "string" },
                  branch: { type: "string" }
                },
                required: ["id", "label"]
              }
            },
            edges: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  from: { type: "string" },
                  to: { type: "string" },
                  stepNumber: { type: "number" },
                  label: { type: "string" },
                  techLabel: { type: "string" },
                  risk: { type: "string", enum: ["low", "medium", "high"] },
                  animated: { type: "boolean" }
                },
                required: ["from", "to"]
              }
            }
          }
        },
        diagramSpec: {
          type: "object",
          description: "Optional 5-grammar Diagram Spec alias or direct specification.",
          properties: {
            diagramType: {
              type: "string",
              enum: ["architecture", "sequence", "state-flow", "cause-effect", "flow-diff", "subway-map", "before-after", "decision-tree"]
            },
            grammar: {
              type: "string",
              enum: ["architecture", "sequence", "state-flow", "cause-effect", "flow-diff", "subway-map", "before-after", "decision-tree"]
            },
            title: { type: "string" },
            techTitle: { type: "string" },
            viewBoxWidth: { type: "number" },
            groups: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  label: { type: "string" },
                  lane: { type: "string" }
                }
              }
            },
            nodes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  label: { type: "string" },
                  sublabel: { type: "string" },
                  techLabel: { type: "string" },
                  role: { type: "string" },
                  file: { type: "string" },
                  risk: { type: "string", enum: ["low", "medium", "high"] },
                  status: { type: "string", enum: ["done", "active", "pending", "warning"] },
                  lane: { type: "string" },
                  branch: { type: "string" }
                },
                required: ["id", "label"]
              }
            },
            edges: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  from: { type: "string" },
                  to: { type: "string" },
                  stepNumber: { type: "number" },
                  label: { type: "string" },
                  techLabel: { type: "string" },
                  risk: { type: "string", enum: ["low", "medium", "high"] },
                  animated: { type: "boolean" }
                },
                required: ["from", "to"]
              }
            }
          }
        },
        visualFlow: {
          type: "array",
          description: "Optional fallback 3–4 step sequence if diagram is omitted.",
          items: {
            type: "object",
            properties: {
              step: { type: "string" },
              icon: { type: "string" },
              title: { type: "string" },
              subtitle: { type: "string" },
              status: { type: "string", enum: ["done", "active", "pending", "warning"] }
            },
            required: ["title", "subtitle"]
          }
        },
        bugReport: {
          type: "object",
          description: "Required when responseType='bug'. Write in concise STE-80 active voice.",
          properties: {
            cause: { type: "string" },
            plan: { type: "string" },
            succeeded: { type: "string", enum: ["yes", "partial", "no"] },
            successSummary: { type: "string" },
            consequences: { type: "string" }
          }
        },
        implementationReport: {
          type: "object",
          description: "Required when responseType='implementation'. Write in concise STE-80 active voice.",
          properties: {
            objective: { type: "string" },
            planAndWhy: { type: "string" },
            result: { type: "string" },
            consequences: { type: "string" }
          }
        },
        proofClaims: {
          type: "array",
          description: "Top 1–3 concrete claims paired with evidence (merged into Card 3).",
          items: {
            type: "object",
            properties: {
              claim: { type: "string" },
              evidence: { type: "string" },
              detail: { type: "string" },
              status: { type: "string", enum: ["verified", "inferred", "unverified"] }
            },
            required: ["claim", "evidence"]
          }
        },
        uncertaintyAudit: {
          type: "array",
          description: "1–3 areas where this diagram or explanation is least certain (merged into Card 4).",
          items: {
            type: "object",
            properties: {
              area: { type: "string" },
              reason: { type: "string" },
              riskLevel: { type: "string", enum: ["low", "medium", "high"] }
            },
            required: ["area", "reason"]
          }
        },
        verificationChecklist: {
          type: "array",
          description: "1–3 human verification checks for the user (merged into Card 4).",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              text: { type: "string" },
              source: { type: "string" },
              risk: { type: "string", enum: ["low", "medium", "high"] },
              checked: { type: "boolean" }
            },
            required: ["text"]
          }
        },
        microBlocks: {
          type: "array",
          description: "Optional ordered list of microBlock IDs below the radar card.",
          items: {
            type: "string",
            enum: ["unclear", "choices", "diagram", "proof-audit", "concepts", "lessons"]
          }
        },
        concepts: {
          type: "array",
          description: "Optional concepts (<= 6) for Stage 1 drawer and Stage 2 deep dive.",
          items: {
            type: "object",
            properties: {
              slug: { type: "string" },
              label: { type: "string" },
              techSymbol: { type: "string" },
              targetPlugin: {
                type: "string",
                enum: ["excalidraw", "visualize", "vectorcraft", "designcraft"]
              },
              stage1: {
                type: "object",
                properties: {
                  definition: { type: "string" },
                  analogy: { type: "string" },
                  microVisualSpec: {
                    type: "object",
                    properties: {
                      type: { type: "string", enum: ["loop-3node", "pipeline-3node", "split-compare"] },
                      nodes: { type: "array", items: { type: "string" } }
                    }
                  }
                }
              },
              stage2: {
                type: "object",
                properties: {
                  howItWorks: { type: "string" },
                  keyTradeOff: { type: "string" },
                  inYourCodebase: { type: "string" }
                }
              },
              stage2Prompt: { type: "string" }
            },
            required: ["label"]
          }
        },
        complexityOverride: {
          type: "string",
          enum: ["simple", "complex"],
          description: "Optional complexity override. Animation scenes are only kept for complex workflows."
        },
        explainerScenes: {
          type: "array",
          description: "Only provide for COMPLEX workflows (multi-file, multi-layer, or branching). 4–6 timed animated walkthrough scenes.",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              durationSec: { type: "number" },
              title: { type: "string" },
              visualType: { type: "string", enum: ["highlight-start", "pulse-flow", "highlight-end", "audit-warning"] },
              highlightNodeIds: { type: "array", items: { type: "string" } },
              callout: { type: "string" },
              narration: { type: "string" }
            },
            required: ["title", "narration"]
          }
        },
        lessonsLearned: {
          type: "array",
          description: "Lessons learned from this turn. Confirmed lessons save to ZCode Memory.",
          items: {
            type: "object",
            properties: {
              slug: { type: "string" },
              title: { type: "string" },
              summary: { type: "string" },
              why: { type: "string" },
              howToApply: { type: "string" },
              memoryType: { type: "string", enum: ["feedback", "project"] },
              confirmed: { type: "boolean" }
            },
            required: ["title", "summary"]
          }
        }
      },
      required: ["responseType", "tldrHeadline"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      },
      "openai/ui": { preferredModelDisplayMode: "fullscreen" }
    }
  },
  {
    name: "vibe_debrief_set_persona",
    description:
      "Update persisted VibeCompass workspace settings (themePreference, language, preferredModel). Legacy persona/responseType/ste100Enabled parameters remain schema-compatible but are not rendered in the Calm HUD.",
    inputSchema: {
      type: "object",
      properties: {
        persona: {
          type: "string",
          enum: ["vibe-mentor", "visual-mapper", "indie-founder", "eli5-storyteller"]
        },
        responseType: {
          type: "string",
          enum: ["bug", "implementation"]
        },
        ste100Enabled: {
          type: "boolean"
        },
        language: {
          type: "string",
          description: "Active explanation language code (e.g. 'en', 'fr')."
        },
        preferredModel: {
          type: "string",
          description: "Preferred clarification model ID or 'auto-cheapest'."
        },
        themePreference: {
          type: "string",
          enum: ["auto", "dark", "light"],
          description: "Surface theme override ('auto', 'dark', or 'light')."
        },
        muteConceptId: {
          type: "string",
          description: "Study Guide concept card ID to collapse or expand ('Already know this')."
        },
        muted: {
          type: "boolean",
          description: "Explicit mute state for muteConceptId; toggles current state if omitted."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_toggle_check",
    description:
      "Toggle a verification checklist item in Card 4 (or update STE-80 clarity setting) and persist to workspace state.",
    inputSchema: {
      type: "object",
      properties: {
        checkId: {
          type: "string",
          description: "The verificationChecklist item ID to toggle."
        },
        checked: {
          type: "boolean",
          description: "Explicit checked state; toggles current value if omitted."
        }
      },
      required: ["checkId"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_export_html",
    description:
      "Generate and save a standalone, zero-dependency discardable HTML explainer artifact for the current debrief (includes STE-80 summary, interactive SVG diagram, checklist, and complex explainer player if applicable). Pass { conceptSlug, targetPlugin } to render the mandatory Stage 2 3-column HTML fallback (How It Works / Key Trade-off / In Your Codebase) with a missing-banner when the target visual plugin is not installed.",
    inputSchema: {
      type: "object",
      properties: {
        conceptSlug: {
          type: "string",
          description: "Optional concept slug from currentDebrief.concepts. When null/omitted, the Stage 2 columns are synthesized from the debrief plan/result/consequences."
        },
        targetPlugin: {
          type: "string",
          enum: ["excalidraw", "visualize", "vectorcraft", "designcraft"],
          description: "Optional missing visual plugin. When set, the export includes the stage2-popout 3-column fallback grid, floating telemetry pill, and missing-banner with Install CTA."
        },
        viewState: {
          type: "object",
          description: "Optional wide-canvas continuity view-state snapshot (expanded, focalView, notchId, selection, activeEdgeId, openDrawer)."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_generate_explainer",
    description:
      "Legacy soft-deprecated tool preserved for AD-6 schema compatibility: synthesizes animated explainer scenes for the stored debrief when invoked directly (unadvertised in Calm HUD v1).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_confirm_lesson",
    description:
      "Confirm a Lesson Learned and save it permanently to ZCode's project memory directory (<slug>.md + MEMORY.md index).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        slug: { type: "string" },
        title: { type: "string" },
        summary: { type: "string" },
        why: { type: "string" },
        howToApply: { type: "string" },
        memoryType: { type: "string", enum: ["feedback", "project"] }
      },
      required: ["title", "summary"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_atlas_scan",
    description:
      "On-demand Tier 0/1 local scan: returns the Lit-vs-Fogged atlas for the active Hot Ring, active regret catches (max 3), blast-radius contours, and guardrail anchor validity. All deterministic, zero AI calls.",
    inputSchema: {
      type: "object",
      properties: {
        filePaths: {
          type: "array",
          items: { type: "string" },
          description: "Optional explicit file paths to include in the Hot Ring scan."
        },
        scope: {
          type: "string",
          enum: ["touched", "1-hop", "full"],
          description: "Scan scope: touched files only, 1-hop importers, or full Hot Ring (default: 1-hop)."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "vibe_debrief_guardrail_action",
    description:
      "Dispatch a guardrail or fog action: ratify an AI-Guessed assumption as Human-Decided, dismiss a duplicate pair (immune tolerance), save a guardrail rule, or clear fog on a file.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["ratify", "dismiss-twin", "save-guardrail", "clear-fog"],
          description: "The action to perform."
        },
        filePath: {
          type: "string",
          description: "Relative file path for ratify or clear-fog actions."
        },
        twinFileA: {
          type: "string",
          description: "First file of a duplicate pair (for dismiss-twin)."
        },
        twinFileB: {
          type: "string",
          description: "Second file of a duplicate pair (for dismiss-twin)."
        },
        guardrailRule: {
          type: "object",
          description: "Guardrail rule object (for save-guardrail action).",
          properties: {
            anchorPath: { type: "string" },
            anchorSymbol: { type: "string" },
            rule: { type: "string" }
          },
          required: ["anchorPath", "anchorSymbol", "rule"]
        },
        destination: {
          type: "string",
          enum: ["memory", "agents"],
          description: "Guardrail destination: ZCode MEMORY.md (default) or AGENTS.md managed block."
        },
        whyNote: {
          type: "string",
          description: "Optional short note explaining the action (e.g., why a duplicate was dismissed)."
        }
      },
      required: ["action"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        surface: SURFACE_ID,
        visibility: ["model", "app"]
      }
    }
  }
];

async function handleToolCall(name, args = {}) {
  const workspaceRoot = getWorkspaceRoot();

  if (name === "vibe_debrief_get_state" && args.explainRequest !== undefined && args.explainRequest !== null) {
    const req = args.explainRequest;
    const persistHistory =
      Boolean(req && typeof req === "object" && !Array.isArray(req)) &&
      (req.mode === undefined || req.mode === "ask") &&
      req.persistHistory !== false;
    const explainResult = await answerSideChannelQuestion(workspaceRoot, req, {
      persistHistory
    });
    const textSummary =
      explainResult.mode === "history"
        ? `Loaded ${Array.isArray(explainResult.history) ? explainResult.history.length : 0} saved private question(s).`
        : explainResult.answer?.text ||
          explainResult.statusNotice ||
          "Side-channel explanation ready.";
    return {
      content: [
        {
          type: "text",
          text: textSummary
        }
      ],
      structuredContent: {
        schemaVersion: 1,
        isolated: true,
        explainResult
      }
    };
  }

  if (name === "vibe_debrief_open" || name === "vibe_debrief_get_state") {
    const state = loadPersistedState(workspaceRoot);
    let updatedDebrief = state.currentDebrief;
    let activePersona = state.activePersona || "vibe-mentor";

    if (args.persona) {
      activePersona = args.persona;
      if (updatedDebrief) {
        updatedDebrief = { ...updatedDebrief, persona: args.persona };
      }
    }
    if (args.responseType && updatedDebrief) {
      updatedDebrief = { ...updatedDebrief, responseType: args.responseType };
    }
    if (args.persona || args.responseType) {
      savePersistedState(workspaceRoot, {
        activePersona,
        currentDebrief: updatedDebrief
      });
    }
    if (name === "vibe_debrief_get_state" && args.acknowledgeSignal === true) {
      acknowledgeRhythmSignal(workspaceRoot, {
        signalId: typeof args.signalId === "string" && args.signalId.trim() ? args.signalId.trim() : undefined
      });
    }

    const panelState = buildFullPanelState(workspaceRoot, {
      studyGuideRefresh: name === "vibe_debrief_get_state" && args.refresh === true
    });
    if (name === "vibe_debrief_get_state" && args.curatorTarget !== undefined && args.curatorTarget !== null) {
      panelState.curatorStory = await buildCuratorStory(workspaceRoot, args.curatorTarget, {
        studyGuide: panelState.studyGuide
      });
    }
    return {
      content: [{ type: "text", text: formatDebriefMarkdown(panelState) }],
      structuredContent: panelState
    };
  }

  if (name === "vibe_debrief_publish") {
    const state = loadPersistedState(workspaceRoot);
    const activePersona = args.persona || state.activePersona || "vibe-mentor";
    const responseType = args.responseType === "bug" ? "bug" : "implementation";
    const ste100Enabled = args.ste100Mode !== undefined ? Boolean(args.ste100Mode) : state.ste100Enabled !== false;
    const polish = (txt) => (ste100Enabled ? applySte100Polish(txt) : String(txt || "").trim());

    const containedRelPaths = [];
    const seenRelPaths = new Set();
    const addContainedPath = (rawCandidate) => {
      const candidate =
        typeof rawCandidate === "string"
          ? rawCandidate
          : rawCandidate && typeof rawCandidate === "object"
          ? typeof rawCandidate.path === "string"
            ? rawCandidate.path
            : typeof rawCandidate.file === "string"
            ? rawCandidate.file
            : null
          : null;
      if (!candidate || !candidate.trim()) return;
      const resolved = resolveWorkspacePath(workspaceRoot, candidate, { allowAbsolute: true });
      if (!resolved?.rel) return;
      if (resolved.rel === ".zcode" || resolved.rel.startsWith(".zcode/")) return;
      if (seenRelPaths.has(resolved.rel)) return;
      seenRelPaths.add(resolved.rel);
      containedRelPaths.push(resolved.rel);
    };

    if (Array.isArray(args.touchedFiles)) {
      for (const item of args.touchedFiles) addContainedPath(item);
    }
    for (const item of state.recentTouchedFiles || []) {
      addContainedPath(item);
    }
    const touchedFiles = containedRelPaths.map(classifyFileRole);

    const defaultFlow =
      responseType === "bug"
        ? [
            { step: "1", icon: "🔴", title: "Root Cause", subtitle: "Pinpointed trigger", status: "done" },
            { step: "2", icon: "🛠️", title: "Fix Plan", subtitle: "Targeted fix", status: "done" },
            {
              step: "3",
              icon: args.bugReport?.succeeded === "no" ? "❌" : args.bugReport?.succeeded === "partial" ? "⚠️" : "✅",
              title: args.bugReport?.succeeded === "no" ? "Not Fixed Yet" : args.bugReport?.succeeded === "partial" ? "Partial Fix" : "Fix Succeeded",
              subtitle: "Outcome checked",
              status: args.bugReport?.succeeded === "no" ? "warning" : "done"
            },
            { step: "4", icon: "🧠", title: "Verify & Save", subtitle: "Audit + Memory", status: "active" }
          ]
        : [
            { step: "1", icon: "🎯", title: "Objective", subtitle: "Clear purpose", status: "done" },
            { step: "2", icon: "🧭", title: "Plan & Why", subtitle: "Pragmatic path", status: "done" },
            { step: "3", icon: "🏆", title: "Result", subtitle: "Working delivery", status: "done" },
            { step: "4", icon: "🌊", title: "Verify & Save", subtitle: "Audit + Memory", status: "active" }
          ];

    const normalizedLessons = (Array.isArray(args.lessonsLearned) ? args.lessonsLearned : []).map((l, idx) => ({
      id: `lesson-${Date.now()}-${idx}`,
      slug: l.slug || `vibe-lesson-${idx + 1}`,
      title: polish(l.title || "Key Takeaway"),
      summary: polish(l.summary || l.title || ""),
      why: polish(l.why || "Prevents repeat issues and keeps multi-project vibe coding fast."),
      howToApply: polish(l.howToApply || "Apply this rule when working on similar code."),
      memoryType: l.memoryType === "project" ? "project" : "feedback",
      confirmed: Boolean(l.confirmed)
    }));

    const draftDebrief = {
      id: `debrief-${Date.now()}`,
      createdAt: new Date().toISOString(),
      responseType,
      persona: activePersona,
      tldrHeadline: polish(args.tldrHeadline || "Visual summary of the last response."),
      realWorldAnalogy: polish(
        args.realWorldAnalogy ||
          "Think of this change like upgrading a key connector on your workbench — cleaner flow and fewer moving parts."
      ),
      visualFlow:
        Array.isArray(args.visualFlow) && args.visualFlow.length > 0
          ? args.visualFlow.map((node, i) => ({
              step: node.step || String(i + 1),
              icon: node.icon || "✨",
              title: node.title,
              subtitle: node.subtitle,
              status: node.status || "done"
            }))
          : defaultFlow,
      bugReport: {
        cause: polish(args.bugReport?.cause || state.currentDebrief?.bugReport?.cause || "See implementation view or run on a bug turn."),
        plan: polish(args.bugReport?.plan || state.currentDebrief?.bugReport?.plan || "Targeted fix plan."),
        succeeded: args.bugReport?.succeeded || "yes",
        successSummary: polish(
          args.bugReport?.successSummary ||
            (args.bugReport?.succeeded === "no"
              ? "Fix did not succeed yet — check blocker details."
              : args.bugReport?.succeeded === "partial"
              ? "Partially fixed — needs verification."
              : "Yes — Fix applied and verified.")
        ),
        consequences: polish(
          args.bugReport?.consequences ||
            state.currentDebrief?.bugReport?.consequences ||
            "Fixes the error cleanly without breaking neighboring features."
        )
      },
      implementationReport: {
        objective: polish(
          args.implementationReport?.objective ||
            state.currentDebrief?.implementationReport?.objective ||
            args.tldrHeadline
        ),
        planAndWhy: polish(
          args.implementationReport?.planAndWhy ||
            state.currentDebrief?.implementationReport?.planAndWhy ||
            "Chose the most direct approach with high ROI and low complexity."
        ),
        result: polish(
          args.implementationReport?.result ||
            state.currentDebrief?.implementationReport?.result ||
            "Implementation complete and wired."
        ),
        consequences: polish(
          args.implementationReport?.consequences ||
            state.currentDebrief?.implementationReport?.consequences ||
            "Ready to use immediately with minimal maintenance overhead."
        )
      },
      lessonsLearned: normalizedLessons,
      touchedFiles,
      diagram: args.diagram,
      diagramSpec: args.diagramSpec,
      complexityOverride: args.complexityOverride,
      explainerScenes: args.explainerScenes,
      proofClaims: Array.isArray(args.proofClaims)
        ? args.proofClaims.slice(0, 3).map((p) => ({
            claim: polish(p.claim),
            evidence: String(p.evidence || "Verified"),
            status: ["verified", "inferred", "unverified"].includes(p.status) ? p.status : "verified",
            ...(p.detail ? { detail: String(p.detail) } : {})
          }))
        : undefined,
      uncertaintyAudit: Array.isArray(args.uncertaintyAudit)
        ? args.uncertaintyAudit.slice(0, 3).map((u) => ({
            area: String(u.area || "Assumption"),
            reason: polish(u.reason || ""),
            riskLevel: ["low", "medium", "high"].includes(u.riskLevel) ? u.riskLevel : "medium"
          }))
        : undefined,
      verificationChecklist: Array.isArray(args.verificationChecklist)
        ? args.verificationChecklist.slice(0, 4).map((c, idx) => ({
            id: c.id || `chk-${Date.now()}-${idx}`,
            text: polish(c.text),
            source: String(c.source || "Manual check"),
            risk: ["low", "medium", "high"].includes(c.risk) ? c.risk : "low",
            checked: Boolean(c.checked)
          }))
        : undefined,
      verdict: args.verdict,
      minimalMode: args.minimalMode,
      heuristicConfidence: args.heuristicConfidence,
      rawQuote: args.rawQuote,
      xray: args.xray,
      waitingOnYou: args.waitingOnYou,
      choices: args.choices,
      microBlocks: args.microBlocks,
      concepts: args.concepts
    };

    const enriched = ensureDebriefEnriched(draftDebrief, state);
    const newDebrief = withFreshnessLock(workspaceRoot, enriched);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const publishRhythm = evaluatePublishRhythm({
      moment: args.moment,
      milestone: args.milestone,
      scopeSummary: args.scopeSummary,
      tldrHeadline: newDebrief.tldrHeadline,
      touchedFiles: containedRelPaths,
      turnCount: state.turnCount,
      rhythm: state.rhythm,
      resumeRecap: state.resumeRecap,
      lastSessionAt: state.lastSessionAt,
      nowMs
    });

    const prevHistory = Array.isArray(state.history) ? state.history : [];
    savePersistedState(workspaceRoot, {
      activePersona,
      ste100Enabled,
      currentDebrief: newDebrief,
      history: [newDebrief, ...prevHistory].slice(0, 15),
      agentPublishedThisTurn: true,
      lastSessionAt: nowIso,
      rhythm: publishRhythm.rhythm,
      ...(publishRhythm.clearResumeRecap ? { resumeRecap: null } : {})
    });

    for (const lesson of normalizedLessons) {
      if (lesson.confirmed) {
        confirmAndSaveLessonToZCodeMemory(workspaceRoot, lesson);
      }
    }

    const panelState = buildFullPanelState(workspaceRoot, { includeStudyGuide: false });
    return {
      content: [{ type: "text", text: formatDebriefMarkdown(panelState) }],
      structuredContent: {
        ...panelState,
        publishContract: CALM_HUD_PUBLISH_CONTRACT
      }
    };
  }

  if (name === "vibe_debrief_set_persona") {
    const hasMuteArg = args.muteConceptId !== undefined;
    const muteConceptId = typeof args.muteConceptId === "string" ? args.muteConceptId.trim().slice(0, 128) : "";
    const hasSettingsArgs =
      args.persona !== undefined ||
      args.responseType !== undefined ||
      args.ste100Enabled !== undefined ||
      args.language !== undefined ||
      args.preferredModel !== undefined ||
      args.themePreference !== undefined;

    if (hasMuteArg && !muteConceptId && !hasSettingsArgs) {
      const panelState = buildFullPanelState(workspaceRoot);
      return {
        content: [
          {
            type: "text",
            text: "Ignored empty concept ID; study guide mute state unchanged."
          }
        ],
        structuredContent: panelState
      };
    }

    if (muteConceptId && !hasSettingsArgs) {
      const res = toggleMutedStudyConcept(
        workspaceRoot,
        muteConceptId,
        typeof args.muted === "boolean" ? args.muted : undefined
      );
      const panelState = buildFullPanelState(workspaceRoot);
      return {
        content: [
          {
            type: "text",
            text: `Updated study guide concept '${res.conceptId}' (muted: ${res.muted ? "yes" : "no"}).`
          }
        ],
        structuredContent: panelState
      };
    }

    const state = loadPersistedState(workspaceRoot);
    const validPersonas = PERSONAS.map((p) => p.id);
    const activePersona = validPersonas.includes(args.persona)
      ? args.persona
      : state.activePersona || "vibe-mentor";
    const ste100Enabled =
      args.ste100Enabled !== undefined ? Boolean(args.ste100Enabled) : state.ste100Enabled !== false;
    const language =
      typeof args.language === "string" && args.language.trim()
        ? args.language.trim().slice(0, 16)
        : state.language || "en";
    const preferredModel =
      typeof args.preferredModel === "string" && args.preferredModel.trim()
        ? args.preferredModel.trim().slice(0, 128)
        : state.preferredModel || "auto-cheapest";
    const themePreference = ["auto", "dark", "light"].includes(args.themePreference)
      ? args.themePreference
      : ["auto", "dark", "light"].includes(state.themePreference)
        ? state.themePreference
        : "auto";
    const validResponseType =
      args.responseType === "bug" || args.responseType === "implementation"
        ? args.responseType
        : undefined;

    const currentDebrief = state.currentDebrief
      ? {
          ...state.currentDebrief,
          persona: activePersona,
          responseType: validResponseType || state.currentDebrief.responseType
        }
      : undefined;

    let mutedStudyConceptsPatch = {};
    if (muteConceptId) {
      const existingMuted = normalizeMutedStudyConcepts(state.mutedStudyConcepts);
      const wasMuted = existingMuted.includes(muteConceptId);
      const nextMuted = typeof args.muted === "boolean" ? args.muted : !wasMuted;
      const nextList = nextMuted
        ? [muteConceptId, ...existingMuted.filter((item) => item !== muteConceptId)]
        : existingMuted.filter((item) => item !== muteConceptId);
      mutedStudyConceptsPatch = { mutedStudyConcepts: nextList };
    }

    savePersistedState(workspaceRoot, {
      activePersona,
      ste100Enabled,
      language,
      preferredModel,
      themePreference,
      ...mutedStudyConceptsPatch,
      ...(currentDebrief ? { currentDebrief } : {})
    });

    const panelState = buildFullPanelState(workspaceRoot);
    return {
      content: [
        {
          type: "text",
          text: `Updated Vibe Debrief settings (persona: ${activePersona}, STE-80: ${ste100Enabled ? "on" : "off"}, lang: ${language}, theme: ${themePreference}, model: ${preferredModel}).`
        }
      ],
      structuredContent: panelState
    };
  }

  if (name === "vibe_debrief_toggle_check") {
    const state = loadPersistedState(workspaceRoot);
    const cur = state.currentDebrief;
    if (cur && Array.isArray(cur.verificationChecklist)) {
      const updatedChecklist = cur.verificationChecklist.map((c) =>
        c.id === args.checkId ? { ...c, checked: args.checked !== undefined ? Boolean(args.checked) : !c.checked } : c
      );
      savePersistedState(workspaceRoot, {
        currentDebrief: { ...cur, verificationChecklist: updatedChecklist }
      });
    }
    const panelState = buildFullPanelState(workspaceRoot);
    return {
      content: [{ type: "text", text: `Updated verification check (${args.checkId}).` }],
      structuredContent: panelState
    };
  }

  if (name === "vibe_debrief_export_html") {
    const panelState = buildFullPanelState(workspaceRoot);
    // Story 7.3 (AD-17) & Story 17.2 — optional Stage 2 missing-plugin fallback + wide-canvas viewState continuity.
    const exportOptions = {
      conceptSlug: args.conceptSlug ? String(args.conceptSlug) : null,
      targetPlugin: args.targetPlugin ? String(args.targetPlugin) : null,
      viewState:
        args.viewState && typeof args.viewState === "object" && !Array.isArray(args.viewState)
          ? args.viewState
          : null
    };
    const artifact = saveStandaloneHtmlArtifact(workspaceRoot, panelState, exportOptions);
    return {
      content: [
        {
          type: "text",
          text: `🌐 Exported standalone interactive HTML explainer:\n- [${artifact.fileName}](${artifact.filePath}) (${Math.round(artifact.bytes / 1024)} KB)`
        }
      ],
      structuredContent: {
        ...panelState,
        exportedArtifact: { ...artifact, ...exportOptions }
      }
    };
  }

  if (name === "vibe_debrief_generate_explainer") {
    const state = loadPersistedState(workspaceRoot);
    const cur = state.currentDebrief;
    if (cur) {
      const scenes = buildExplainerScenesForDebrief(cur);
      savePersistedState(workspaceRoot, {
        currentDebrief: {
          ...cur,
          complexity: { ...(cur.complexity || {}), level: "complex", reason: cur.complexity?.reason || "Generated on demand" },
          explainerScenes: scenes
        }
      });
    }
    const panelState = buildFullPanelState(workspaceRoot);
    return {
      content: [{ type: "text", text: `🎬 Generated ${panelState.currentDebrief?.explainerScenes?.length || 0} animated explainer scenes.` }],
      structuredContent: panelState
    };
  }

  if (name === "vibe_debrief_confirm_lesson") {
    const record = confirmAndSaveLessonToZCodeMemory(workspaceRoot, args);
    const panelState = buildFullPanelState(workspaceRoot);
    return {
      content: [
        {
          type: "text",
          text: [
            `✅ Confirmed Lesson Learned and saved to ZCode Memory!`,
            `- **Title:** ${record.title}`,
            `- **Memory File:** \`${record.savedMemoryPath}\``,
            `- **Index Updated:** \`${record.memoryIndexPath}\``,
            `- **Summary:** ${record.summary}`,
            `- **Why:** ${record.why}`,
            `- **How to apply:** ${record.howToApply}`
          ].join("\n")
        }
      ],
      structuredContent: {
        ...panelState,
        lastSavedLesson: record
      }
    };
  }

  if (name === "vibe_debrief_atlas_scan") {
    const scope = args.scope === undefined || args.scope === null ? "1-hop" : args.scope;
    if (!["touched", "1-hop", "full"].includes(scope)) {
      throw new Error(`Invalid scope "${String(scope)}": expected one of touched, 1-hop, full.`);
    }
    // Keep only string entries that stay inside the workspace (posix keys).
    const requested = (Array.isArray(args.filePaths) ? args.filePaths : []).filter((p) => typeof p === "string");
    const filePaths = requested.map((p) => resolveWorkspacePath(workspaceRoot, p)?.rel).filter(Boolean);
    if (requested.length > 0 && filePaths.length === 0) {
      throw new Error("None of the supplied filePaths resolve to a file inside the workspace.");
    }
    const panelState = buildFullPanelState(workspaceRoot);

    // Tier 0: build Hot Ring from touched files or explicit paths
    const hotRing = buildHotRing(workspaceRoot, {
      touchedFiles: filePaths.length > 0 ? filePaths : (panelState?.currentDebrief?.touchedFiles || []).map((f) => f.file),
      maxScan: 60,
      scope
    });

    // Tier 1: detect reuse/regrets and compute blast radius
    const atlasState = loadAtlasState(workspaceRoot);
    const litFogged = computeLitVsFogged(workspaceRoot, atlasState, hotRing);
    const catches = detectReuseAndRegrets(workspaceRoot, hotRing, { maxCatches: 3, minConfidence: 0.82 });

    // Blast radius for hot ring files
    const blastRadii = {};
    for (const relPath of hotRing.files.slice(0, 10)) {
      blastRadii[relPath] = computeBlastRadius(workspaceRoot, relPath);
    }

    // Guardrail anchor check
    const guardrailStatus = checkGuardrailAnchors(workspaceRoot);
    const activeGuardrails = loadActiveGuardrails(workspaceRoot);

    // Freshness gate — litFiles entries are { blobSha, ... } objects, so map
    // them to the Record<relPath, string> shape detectFileChanges requires
    // (Story 9.1: passing raw objects flagged every lit file stale).
    const freshStatus = detectFileChanges(workspaceRoot, extractLitBlobShas(atlasState.litFiles));

    return {
      content: [
        {
          type: "text",
          text: [
            `🗺️ **VibeCompass Atlas Scan** (${scope} scope)`,
            ``,
            `**Lit-vs-Fogged:** ${litFogged.lit.length} lit · ${litFogged.fogged.length} fogged · ${litFogged.neutral.length} neutral`,
            `**Regret Catches:** ${catches.length} active`,
            `**Guardrails:** ${activeGuardrails.length} active · ${guardrailStatus.brokenAnchor.length} broken anchors`,
            `**Freshness:** ${freshStatus.stale ? `${freshStatus.changed.length} stale files` : "All fresh"}`,
            ``,
            ...catches.map((c, i) => `**Catch ${i + 1}:** \`${c.newFile}\` near-twin of \`${c.existingFile}\` (confidence: ${c.confidence}, horizon: ${c.regretHorizon})`)
          ].join("\n")
        }
      ],
      structuredContent: {
        ...panelState,
        atlas: { hotRing, litFogged, catches, blastRadii, guardrailStatus, activeGuardrails, freshStatus }
      }
    };
  }

  if (name === "vibe_debrief_guardrail_action") {
    const action = args.action;
    let resultText = "";
    let details = {};

    // Validate a target file for ratify/clear-fog: inside the workspace and hashable.
    function resolveGuardrailTarget(root, rawPath, label) {
      if (typeof rawPath !== "string" || !rawPath) throw new Error(`filePath required for ${label} action`);
      const target = resolveWorkspacePath(root, rawPath);
      if (!target) throw new Error(`filePath "${rawPath}" escapes the workspace root or is not a valid relative path.`);
      const blobSha = getFileBlobSha(root, target.rel);
      if (!blobSha) throw new Error(`filePath "${target.rel}" not found or cannot be hashed.`);
      return { filePath: target.rel, blobSha };
    }

    if (action === "ratify") {
      const { filePath, blobSha } = resolveGuardrailTarget(workspaceRoot, args.filePath, "ratify");
      autoClearFog(workspaceRoot, filePath, blobSha);
      resultText = `✅ Ratified \`${filePath}\` as Human-Decided. Fog cleared.`;
      details = { action, filePath, blobSha, status: "ratified" };
    } else if (action === "dismiss-twin") {
      if (
        typeof args.twinFileA !== "string" ||
        !args.twinFileA.trim() ||
        typeof args.twinFileB !== "string" ||
        !args.twinFileB.trim()
      ) {
        throw new Error("twinFileA and twinFileB required as non-empty strings for dismiss-twin action");
      }
      const targetA = resolveWorkspacePath(workspaceRoot, args.twinFileA);
      const targetB = resolveWorkspacePath(workspaceRoot, args.twinFileB);
      if (!targetA || !targetB) {
        throw new Error("twinFileA and twinFileB must stay within the workspace root.");
      }
      if (args.whyNote !== undefined && args.whyNote !== null && typeof args.whyNote !== "string") {
        throw new Error("whyNote must be a string when provided.");
      }
      const fileA = targetA.rel;
      const fileB = targetB.rel;
      const pairHash = hashStructuralPair(fileA, fileB);
      recordImmuneTolerance(workspaceRoot, pairHash, args.whyNote || "");
      resultText = `🔇 Dismissed duplicate pair \`${fileA}\` ↔ \`${fileB}\`. This pair will not be flagged again.`;
      details = { action, fileA, fileB, pairHash, status: "immune-tolerated" };
    } else if (action === "save-guardrail") {
      const destination = args.destination === undefined || args.destination === null ? "memory" : args.destination;
      if (destination !== "memory" && destination !== "agents") {
        throw new Error(`Invalid destination "${String(destination)}": expected memory or agents.`);
      }
      let rawRule;
      if (args.guardrailRule !== undefined) {
        if (!args.guardrailRule || typeof args.guardrailRule !== "object" || Array.isArray(args.guardrailRule)) {
          throw new Error("Invalid guardrailRule: anchorPath (inside the workspace), anchorSymbol, and rule text are required.");
        }
        rawRule = args.guardrailRule;
      } else {
        if (
          typeof args.twinFileA !== "string" ||
          !args.twinFileA.trim() ||
          typeof args.twinFileB !== "string" ||
          !args.twinFileB.trim()
        ) {
          throw new Error("Invalid guardrailRule: provide guardrailRule or valid workspace-contained twinFileA and twinFileB.");
        }
        const targetA = resolveWorkspacePath(workspaceRoot, args.twinFileA);
        const targetB = resolveWorkspacePath(workspaceRoot, args.twinFileB);
        if (!targetA || !targetB) {
          throw new Error("twinFileA and twinFileB must stay within the workspace root.");
        }
        rawRule = synthesizeGuardrailRule({ newFile: targetA.rel, existingFile: targetB.rel });
      }
      const anchorTarget =
        typeof rawRule.anchorPath === "string" ? resolveWorkspacePath(workspaceRoot, rawRule.anchorPath) : null;
      const anchorSymbol = typeof rawRule.anchorSymbol === "string" ? rawRule.anchorSymbol.trim() : "";
      const ruleText = typeof rawRule.rule === "string" ? rawRule.rule.trim() : "";
      if (!anchorTarget || !anchorSymbol || !ruleText) {
        throw new Error("Invalid guardrailRule: anchorPath (inside the workspace), anchorSymbol, and rule text are required.");
      }
      const normalizedRule = {
        ...rawRule,
        anchorPath: anchorTarget.rel,
        anchorSymbol,
        rule: ruleText
      };
      const savedRule = saveGuardrailRule(workspaceRoot, normalizedRule, destination);
      resultText = `🛡️ Guardrail saved: \`${savedRule.rule}\``;
      details = { action, guardrail: savedRule, destination, status: "saved" };
    } else if (action === "clear-fog") {
      const { filePath, blobSha } = resolveGuardrailTarget(workspaceRoot, args.filePath, "clear-fog");
      autoClearFog(workspaceRoot, filePath, blobSha);
      resultText = `🌤️ Fog cleared for \`${filePath}\`.`;
      details = { action, filePath, blobSha, status: "cleared" };
    } else {
      throw new Error(`Unknown guardrail action: ${action}`);
    }

    const panelState = buildFullPanelState(workspaceRoot);
    return {
      content: [{ type: "text", text: resultText }],
      structuredContent: { ...panelState, guardrailAction: details }
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

function sendResponse(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function sendError(id, code, message) {
  process.stdout.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id,
      error: { code, message }
    }) + "\n"
  );
}

const rl = createInterface({ input: process.stdin, terminal: false });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (message.id === undefined || message.id === null) {
    return;
  }

  const { id, method, params } = message;
  try {
    if (method === "initialize") {
      sendResponse(id, {
        protocolVersion: params?.protocolVersion || "2025-11-25",
        capabilities: {
          tools: { listChanged: true },
          resources: { listChanged: true }
        },
        serverInfo: {
          name: "vibe-debrief",
          version: "0.5.0"
        }
      });
      return;
    }

    if (method === "ping") {
      sendResponse(id, {});
      return;
    }

    if (method === "tools/list") {
      sendResponse(id, { tools: TOOLS });
      return;
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        sendResponse(id, result);
      } catch (err) {
        sendResponse(id, {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        });
      }
      return;
    }

    if (method === "resources/list") {
      sendResponse(id, {
        resources: [
          {
            uri: PANEL_URI,
            name: "panel",
            title: "VibeCompass",
            mimeType: HTML_MIME,
            _meta: {
              "zcode/csp": {
                unsafeEval: false
              }
            }
          }
        ]
      });
      return;
    }

    if (method === "resources/templates/list") {
      sendResponse(id, { resourceTemplates: [] });
      return;
    }

    if (method === "resources/read") {
      const uri = params?.uri;
      if (uri === PANEL_URI) {
        const html = readFileSync(PANEL_HTML_PATH, "utf8");
        sendResponse(id, {
          contents: [
            {
              uri: PANEL_URI,
              mimeType: HTML_MIME,
              text: html,
              _meta: {
                "zcode/csp": {
                  unsafeEval: false
                }
              }
            }
          ]
        });
        return;
      }
      sendError(id, -32602, `Unknown resource URI: ${uri}`);
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    sendError(id, -32603, err instanceof Error ? err.message : String(err));
  }
});
