import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  SIDE_CHANNEL_LIMITS,
  SIDE_CHANNEL_SCOPE_KINDS,
  SIDE_CHANNEL_STARTER_CHIPS,
  SIDE_CHANNEL_TRANSPORT_ID,
  answerSideChannelQuestion,
  buildDeterministicSideChannelAnswer,
  buildFullPanelState,
  buildSideChannelScope,
  listSideChannelHistory,
  loadPersistedState,
  savePersistedState
} from "../scripts/debrief-engine.mjs";
import {
  HOOK_RUNNER_PATH,
  MAIN_THREAD_STATE_KEYS,
  MCP_SERVER_PATH,
  PANEL_HTML_PATH,
  REPO_ROOT,
  assertMainThreadStateByteIdentical,
  assertSideChannelAnchorsResolve,
  createTempGitWorkspace,
  createTempHome,
  createTempWorkspace,
  parseJsonLines,
  runHookRunner,
  runMcpServer,
  snapshotMainThreadState,
  withEnv
} from "./helpers.mjs";

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

const C3_BANNED_TERMS = [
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
  /\bplaceholder\b/i,
  /\bvarious\s+(?:changes|updates|improvements|fixes)\b/i
];

function assertC3Clean(text, identifierTokens = [], label = "copy") {
  let scrubbed = String(text || "");
  const sorted = [...new Set(identifierTokens.filter((t) => typeof t === "string" && t.trim()))].sort(
    (a, b) => b.length - a.length
  );
  for (const tok of sorted) {
    scrubbed = scrubbed.split(tok).join(" ");
  }
  for (const rx of C3_BANNED_TERMS) {
    assert.equal(rx.test(scrubbed), false, `${label} violated C3 rule ${rx}: ${JSON.stringify(text)}`);
  }
}

function startLocalHttpStub(handler) {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const rawBody = Buffer.concat(chunks).toString("utf8");
      await handler(req, res, rawBody);
    });
    server.on("error", rejectPromise);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolvePromise({
        baseUrl: `http://127.0.0.1:${addr.port}/v1`,
        port: addr.port,
        close: () =>
          new Promise((resClose) => {
            server.closeAllConnections?.();
            server.close(() => resClose());
          })
      });
    });
  });
}

function createSideChannelFiles() {
  return {
    "src/backoff.mjs": [
      "// Calculates exponential retry wait delays with jitter.",
      "export function retryWithBackoff(attempt, baseMs = 50) {",
      "  const cappedAttempt = Math.min(Math.max(0, attempt), 6);",
      "  return baseMs * Math.pow(2, cappedAttempt);",
      "}",
      "",
      "export async function waitForRetry(attempt, sleepFn = (ms) => new Promise((r) => setTimeout(r, ms))) {",
      "  const delay = retryWithBackoff(attempt);",
      "  await sleepFn(delay);",
      "  return delay;",
      "}",
      ""
    ].join("\n"),
    "src/retryQueue.mjs": [
      'import { retryWithBackoff, waitForRetry } from "./backoff.mjs";',
      "",
      "export async function runQueuedJob(task, maxTries = 3) {",
      "  for (let attempt = 0; attempt < maxTries; attempt++) {",
      "    try {",
      "      return await task();",
      "    } catch (err) {",
      "      if (attempt + 1 >= maxTries) throw err;",
      "      await waitForRetry(attempt);",
      "    }",
      "  }",
      "  return retryWithBackoff(0);",
      "}",
      ""
    ].join("\n"),
    "src/unrelatedSecret.mjs": [
      'export const UNRELATED_TOKEN = "SECRET_UNRELATED_FILE_CONTENT";',
      "export function unrelatedSecretHelper() {",
      "  return UNRELATED_TOKEN;",
      "}",
      ""
    ].join("\n")
  };
}

function populateCanaryMainThreadState(root) {
  return savePersistedState(root, {
    lastUserPrompt: "SECRET_MAIN_THREAD_PROMPT: refactor queue handling",
    lastUserPromptAt: "2026-12-02T09:00:00.000Z",
    lastAssistantMessage: "Updated retryWithBackoff in src/backoff.mjs:2 to cap retries. SECRET_MAIN_THREAD_ASSISTANT_REPLY",
    recentTouchedFiles: ["src/backoff.mjs", "src/unrelatedSecret.mjs"],
    lastCommandExitZero: true,
    lastCommandSummary: "All checks green",
    agentPublishedThisTurn: true,
    turnCount: 4,
    lastSessionAt: "2026-12-02T09:01:00.000Z",
    history: [
      {
        id: "hist-canary-1",
        tldrHeadline: "SECRET_HISTORY_HEADLINE",
        touchedFiles: []
      }
    ],
    confirmedLessons: [
      {
        id: "lesson-canary-1",
        slug: "secret-lesson",
        title: "SECRET_CONFIRMED_LESSON_TITLE",
        confirmed: true
      }
    ]
  });
}

describe("Story 16.1 — Side-channel transport decision & static isolation boundaries", () => {
  it("records the Architecture/PO transport decision in epic-explain-side-channel.md and resolves Unknown 1", () => {
    const epicPath = join(
      REPO_ROOT,
      "_bmad-output",
      "initiative-vibe-debrief",
      "tickets",
      "epic-explain-side-channel",
      "epic-explain-side-channel.md"
    );
    const epicDoc = readFileSync(epicPath, "utf8");

    assert.match(epicDoc, /Decision:\s*2026-12-02/i, "Epic file must carry dated Story 16.1 decision");
    assert.match(epicDoc, /Candidate \(c\)/, "Decision must select Candidate (c)");
    assert.match(epicDoc, /vibe_debrief_get_state/, "Decision must name vibe_debrief_get_state");
    assert.match(epicDoc, /explainRequest/, "Decision must name explainRequest payload");
    assert.match(epicDoc, /ui\/message/, "Decision must address ui/message rejection");
    assert.match(epicDoc, /lastAssistantMessage/, "Decision must confirm on-click reply-quote sourcing");
    assert.doesNotMatch(
      epicDoc,
      /Unknown \(recorded on Story 1\)/,
      "Resolved Story 1 unknown must be replaced by the recorded Architecture/PO decision"
    );
    assert.match(
      epicDoc,
      /Decision:\s*2026-12-02\s*\(Architecture\/PO,\s*Story 16\.3/i,
      "Epic file must carry dated Story 16.3 decision for sideChannelHistory"
    );
    assert.match(epicDoc, /sideChannelHistory/, "Story 16.3 decision must name sideChannelHistory");
    assert.doesNotMatch(
      epicDoc,
      /Unknown \(recorded on Story 3\)/,
      "Resolved Story 3 unknown must be replaced by the recorded Story 16.3 decision"
    );
  });

  it("enforces static isolation: zero side-channel symbols in hooks or publish, zero ui/message in panel.html", () => {
    const hookSrc = readFileSync(HOOK_RUNNER_PATH, "utf8");
    const mcpSrc = readFileSync(MCP_SERVER_PATH, "utf8");
    const panelHtml = readFileSync(PANEL_HTML_PATH, "utf8");

    for (const forbidden of [
      "explainRequest",
      "answerSideChannelQuestion",
      "buildSideChannelScope",
      "buildDeterministicSideChannelAnswer",
      "SIDE_CHANNEL_"
    ]) {
      assert.equal(hookSrc.includes(forbidden), false, `hook-runner.mjs must not reference ${forbidden}`);
    }

    const publishStart = mcpSrc.indexOf('if (name === "vibe_debrief_publish")');
    assert.ok(publishStart > 0, "Expected vibe_debrief_publish branch in mcp-server.mjs");
    const nextBranch = mcpSrc.indexOf('if (name === "vibe_debrief_confirm_lesson")', publishStart);
    assert.ok(nextBranch > publishStart, "Expected next branch after vibe_debrief_publish");
    const publishSlice = mcpSrc.slice(publishStart, nextBranch);
    assert.equal(
      /explainRequest|answerSideChannelQuestion|sideChannel/i.test(publishSlice),
      false,
      "vibe_debrief_publish must not observe or handle side-channel requests"
    );

    assert.equal(
      /ui\/message/.test(panelHtml),
      false,
      "assets/panel.html must never emit ui/message"
    );
  });

  it("exports frozen side-channel contract constants", () => {
    assert.equal(SIDE_CHANNEL_TRANSPORT_ID, "mcp-server-isolated-get-state");
    assert.deepEqual(SIDE_CHANNEL_SCOPE_KINDS, [
      "file",
      "symbol",
      "node",
      "edge",
      "recent-change",
      "ai-reply"
    ]);
    assert.deepEqual(SIDE_CHANNEL_STARTER_CHIPS, [
      "Why is this needed?",
      "Walk me through line by line"
    ]);
    assert.equal(SIDE_CHANNEL_LIMITS.aiTimeoutMs, 15000);
    assert.equal(SIDE_CHANNEL_LIMITS.maxQuoteChars, 800);
    assert.equal(MAIN_THREAD_STATE_KEYS.length, 14);
  });

  it("detects main-thread state mutations with assertMainThreadStateByteIdentical", () => {
    const ws = createTempWorkspace({ files: { "src/a.mjs": "export const x = 1;\n" } });
    try {
      populateCanaryMainThreadState(ws.root);
      const snapBefore = snapshotMainThreadState(ws.root);
      savePersistedState(ws.root, { sideChannelMetaOnly: { ok: true } });
      const snapAfterNonMain = snapshotMainThreadState(ws.root);
      assert.throws(() => assertMainThreadStateByteIdentical(snapBefore, snapAfterNonMain, "strict"));
      assertMainThreadStateByteIdentical(snapBefore, snapAfterNonMain, "non-strict", {
        strictStateFileBytes: false
      });
      savePersistedState(ws.root, { turnCount: 99 });
      const snapAfterMainMutated = snapshotMainThreadState(ws.root);
      assert.throws(() =>
        assertMainThreadStateByteIdentical(snapBefore, snapAfterMainMutated, "mutated-main", {
          strictStateFileBytes: false
        })
      );
    } finally {
      ws.cleanup();
    }
  });
});

describe("Story 16.1 — buildSideChannelScope & scoped-context leak prevention", () => {
  it("packs ONLY the referenced file artifact + bounded facts and leaves main-thread state byte-identical (Row 1)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    try {
      populateCanaryMainThreadState(ws.root);
      const before = snapshotMainThreadState(ws.root);

      const capturedPayloads = [];
      const spyTransport = async (payload) => {
        capturedPayloads.push(payload);
        return {
          answer: "retryWithBackoff in src/backoff.mjs:2 doubles the wait time up to 6 attempts.",
          anchors: [{ filePath: "../evil-injected.mjs", line: 99, ref: "../evil-injected.mjs:99" }]
        };
      };

      const result = await answerSideChannelQuestion(
        ws.root,
        {
          question: "Why is this needed?",
          scope: { scopeKind: "file", filePath: "src/backoff.mjs" }
        },
        { transport: spyTransport }
      );

      assert.equal(result.ok, true);
      assert.equal(result.isolated, true);
      assert.equal(result.aiUsed, true);
      assert.equal(result.transport, SIDE_CHANNEL_TRANSPORT_ID);
      assert.equal(capturedPayloads.length, 1);

      const sent = capturedPayloads[0];
      assert.deepEqual(Object.keys(sent).sort(), ["question", "scopedContext"]);
      assert.equal(sent.question, "Why is this needed?");
      assert.equal(sent.scopedContext.artifact.filePath, "src/backoff.mjs");
      assert.equal(sent.scopedContext.artifact.quote, null);
      assert.equal(sent.scopedContext.artifact.quoteSource, null);

      const facts = sent.scopedContext.facts;
      assert.ok(facts.snippet && facts.snippet.text.includes("retryWithBackoff"));
      assert.ok(facts.snippet.text.split("\n").length <= SIDE_CHANNEL_LIMITS.maxSnippetLines);
      assert.ok(facts.snippet.text.length <= SIDE_CHANNEL_LIMITS.maxSnippetChars);
      assert.ok(facts.symbols.includes("retryWithBackoff"));
      assert.ok(facts.symbols.length <= SIDE_CHANNEL_LIMITS.maxSymbols);
      assert.ok(facts.neighbors.some((n) => n.filePath === "src/retryQueue.mjs" && n.direction === "imported-by"));
      assert.ok(facts.neighbors.length <= SIDE_CHANNEL_LIMITS.maxNeighbors);
      assert.ok(facts.studyCard && facts.studyCard.id === "concept-retry-backoff");
      assert.ok(facts.anchors.length >= 1 && facts.anchors.length <= SIDE_CHANNEL_LIMITS.maxAnchors);

      const serialized = JSON.stringify(sent);
      for (const secret of [
        "SECRET_MAIN_THREAD_PROMPT",
        "SECRET_MAIN_THREAD_ASSISTANT_REPLY",
        "SECRET_UNRELATED_FILE_CONTENT",
        "SECRET_HISTORY_HEADLINE",
        "SECRET_CONFIRMED_LESSON_TITLE",
        "unrelatedSecret.mjs"
      ]) {
        assert.equal(serialized.includes(secret), false, `Transport payload leaked ${secret}`);
      }

      // Stub-returned bogus anchors are ignored; emitted anchors stay disk-verified
      assert.equal(
        result.anchors.some((a) => a.filePath.includes("evil-injected")),
        false,
        "Fake stub anchors must never appear in result.anchors"
      );
      assertSideChannelAnchorsResolve(ws.root, result, "file-scope-round-trip");

      const after = snapshotMainThreadState(ws.root);
      assertMainThreadStateByteIdentical(before, after, "file-scope-round-trip");
    } finally {
      ws.cleanup();
    }
  });

  it("supports Story 15.4 explainHandoff, symbol/node/edge/recent-change scopes, and commit-hash fallback with zero .zcode writes (Row 2)", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: createSideChannelFiles() });
    try {
      // Make a commit modifying both src/backoff.mjs and src/unrelatedSecret.mjs
      repo.write(
        "src/backoff.mjs",
        repo.read("src/backoff.mjs").replace("baseMs = 50", "baseMs = 100")
      );
      repo.write(
        "src/unrelatedSecret.mjs",
        'export const UNRELATED_TOKEN = "SECRET_UNRELATED_FILE_CONTENT_COMMIT";\n'
      );
      assert.equal(repo.git(["add", "-A"]).status, 0);
      assert.equal(
        repo.git(["commit", "-qm", "Increase default backoff delay"], {
          GIT_AUTHOR_DATE: "2026-12-01T12:00:00+00:00",
          GIT_COMMITTER_DATE: "2026-12-01T12:00:00+00:00"
        }).status,
        0
      );
      const commitHash = repo.git(["rev-parse", "HEAD"]).stdout.trim();

      for (const scopeKind of ["symbol", "node", "edge", "recent-change"]) {
        const handoff = {
          schemaVersion: 1,
          source: "curator-drawer",
          scopeKind,
          filePath: "src/backoff.mjs",
          symbol: "waitForRetry",
          anchorRef: "src/backoff.mjs:7",
          cardId: "concept-retry-backoff",
          commitHash,
          title: "waitForRetry (backoff.mjs)"
        };
        const res = buildDeterministicSideChannelAnswer(repo.root, {
          question: "Walk me through line by line",
          scope: handoff
        });

        assert.equal(res.ok, true, `${scopeKind} must succeed`);
        assert.equal(res.scopeFound, true);
        assert.equal(res.scopedContext.scopeKind, scopeKind);
        assert.equal(res.scopedContext.artifact.filePath, "src/backoff.mjs");
        assert.equal(res.scopedContext.artifact.symbol, "waitForRetry");
        assert.equal(res.scopedContext.artifact.quote, null);
        assert.equal(res.scopedContext.artifact.quoteSource, null);
        assert.ok(res.scopedContext.facts.hunkSummary, `${scopeKind} should include target file hunk`);
        assert.equal(
          res.scopedContext.facts.hunkSummary.includes("SECRET_UNRELATED_FILE_CONTENT_COMMIT"),
          false,
          `${scopeKind} hunkSummary must strictly exclude sibling commit files`
        );
        assert.equal(
          JSON.stringify(res).includes("SECRET_UNRELATED_FILE_CONTENT_COMMIT"),
          false,
          `${scopeKind} result must never include sibling commit file content`
        );
        assertSideChannelAnchorsResolve(repo.root, res, `handoff-${scopeKind}`);
        assertC3Clean(res.answer.text, ["backoff.mjs", "src/backoff.mjs", "waitForRetry", "retryWithBackoff", "retryQueue.mjs"]);
      }

      // Aliases (kind/path/file/line/subject) and string ref targets
      const aliasRes = buildSideChannelScope(repo.root, {
        kind: "symbol",
        path: "src/backoff.mjs",
        symbol: "retryWithBackoff",
        line: 2,
        subject: "Alias check"
      });
      assert.equal(aliasRes.ok, true);
      assert.equal(aliasRes.scopedContext.artifact.anchor.ref, "src/backoff.mjs:2");

      const strRes = buildSideChannelScope(repo.root, "src/backoff.mjs:7");
      assert.equal(strRes.ok, true);
      assert.equal(strRes.scopedContext.artifact.anchor.ref, "src/backoff.mjs:7");

      // Unresolvable commit hash falls back to filePath when provided
      const fallbackRes = buildSideChannelScope(repo.root, {
        scopeKind: "recent-change",
        commitHash: "deadbeef1234",
        filePath: "src/backoff.mjs"
      });
      assert.equal(fallbackRes.ok, true);
      assert.equal(fallbackRes.scopedContext.artifact.filePath, "src/backoff.mjs");
      assert.equal(fallbackRes.scopedContext.artifact.commitHash, null);

      // Unresolvable commit hash without filePath fails cleanly
      const missingCommitRes = buildSideChannelScope(repo.root, {
        scopeKind: "recent-change",
        commitHash: "deadbeef1234"
      });
      assert.equal(missingCommitRes.ok, false);
      assert.equal(missingCommitRes.reason, "target-not-found");

      assert.equal(existsSync(join(repo.root, ".zcode")), false, "Must write zero .zcode files");
    } finally {
      repo.cleanup();
    }
  });

  it("sources AI-reply quote ON CLICK from lastAssistantMessage while keeping routine get_state SM-5 clean (Row 3)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    try {
      const longTail = " x".repeat(500);
      savePersistedState(ws.root, {
        lastUserPrompt: "SECRET_MAIN_THREAD_PROMPT",
        lastAssistantMessage: `Updated retryWithBackoff in src/backoff.mjs:2 to cap retries.${longTail}`,
        history: [{ id: "h1", tldrHeadline: "SECRET_HISTORY_HEADLINE", touchedFiles: [] }]
      });

      // Routine buildFullPanelState MUST omit lastAssistantMessage & lastUserPrompt (SM-5)
      const panelState = await withEnv({ VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }, () =>
        buildFullPanelState(ws.root)
      );
      const panelJson = JSON.stringify(panelState);
      assert.equal(panelJson.includes("Updated retryWithBackoff in src/backoff.mjs:2"), false);
      assert.equal(panelJson.includes("SECRET_MAIN_THREAD_PROMPT"), false);

      const before = snapshotMainThreadState(ws.root);

      let transportCalls = 0;
      const captured = [];
      const spy = async (payload) => {
        transportCalls += 1;
        captured.push(payload);
        return { answer: "Retries stop growing after attempt 6 at src/backoff.mjs:2." };
      };

      // On-click resolve-scope makes zero transport calls & returns bounded quote
      const resolved = await answerSideChannelQuestion(
        ws.root,
        { mode: "resolve-scope", scope: { scopeKind: "ai-reply" } },
        { transport: spy }
      );
      assert.equal(transportCalls, 0, "resolve-scope must make zero transport calls");
      assert.equal(resolved.ok, true);
      assert.equal(resolved.scopeFound, true);
      assert.equal(resolved.scopedContext.artifact.quoteSource, "last-assistant-message");
      assert.ok(resolved.scopedContext.artifact.quote.length <= SIDE_CHANNEL_LIMITS.maxQuoteChars);
      assert.match(resolved.scopedContext.artifact.quote, /^Updated retryWithBackoff in src\/backoff\.mjs:2/);
      assert.ok(resolved.anchors.some((a) => a.ref === "src/backoff.mjs:2"));
      assertSideChannelAnchorsResolve(ws.root, resolved, "ai-reply-resolve-scope");

      // On-click ask sends ONLY bounded quote + referenced file facts
      const asked = await answerSideChannelQuestion(
        ws.root,
        { mode: "ask", question: "Why cap retries?", scope: { scopeKind: "ai-reply" } },
        { transport: spy }
      );
      assert.equal(transportCalls, 1);
      assert.equal(asked.ok, true);
      assert.equal(asked.aiUsed, true);
      const sentJson = JSON.stringify(captured[0]);
      assert.equal(sentJson.includes("SECRET_MAIN_THREAD_PROMPT"), false);
      assert.equal(sentJson.includes("SECRET_UNRELATED_FILE_CONTENT"), false);
      assert.equal(sentJson.includes("SECRET_HISTORY_HEADLINE"), false);
      assert.ok(sentJson.includes("Updated retryWithBackoff in src/backoff.mjs:2"));
      assertSideChannelAnchorsResolve(ws.root, asked, "ai-reply-ask");

      const after = snapshotMainThreadState(ws.root);
      assertMainThreadStateByteIdentical(before, after, "ai-reply-round-trip");
    } finally {
      ws.cleanup();
    }
  });

  it("uses transient quote without reading persisted reply, and handles empty reply cleanly (Row 4)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    try {
      savePersistedState(ws.root, {
        lastAssistantMessage: "PERSISTED_OTHER_REPLY src/unrelatedSecret.mjs:1"
      });
      const before = snapshotMainThreadState(ws.root);

      const captured = [];
      const res = await answerSideChannelQuestion(
        ws.root,
        {
          question: "Explain this quote",
          scope: { scopeKind: "ai-reply", quote: "Use capped backoff in src/backoff.mjs:2." }
        },
        {
          transport: async (payload) => {
            captured.push(payload);
            return { answer: "Capped backoff in src/backoff.mjs:2 bounds the maximum wait." };
          }
        }
      );

      assert.equal(res.ok, true);
      assert.equal(res.scopedContext.artifact.quoteSource, "transient-context");
      assert.equal(res.scopedContext.artifact.quote, "Use capped backoff in src/backoff.mjs:2.");
      assert.equal(JSON.stringify(res).includes("PERSISTED_OTHER_REPLY"), false);
      assert.equal(JSON.stringify(captured).includes("PERSISTED_OTHER_REPLY"), false);
      assertSideChannelAnchorsResolve(ws.root, res, "ai-reply-transient");

      // Empty transient quote falls back to persisted lastAssistantMessage
      const fallbackToPersisted = buildSideChannelScope(ws.root, {
        scopeKind: "ai-reply",
        quote: "   "
      });
      assert.equal(fallbackToPersisted.ok, true);
      assert.equal(fallbackToPersisted.scopeFound, true);
      assert.equal(fallbackToPersisted.scopedContext.artifact.quoteSource, "last-assistant-message");

      assertMainThreadStateByteIdentical(before, snapshotMainThreadState(ws.root), "ai-reply-transient");

      // When BOTH transient quote and persisted lastAssistantMessage are empty -> no-reply-quote
      const emptyWs = createTempWorkspace({ files: createSideChannelFiles() });
      try {
        let called = 0;
        const emptyRes = await answerSideChannelQuestion(
          emptyWs.root,
          { question: "Explain this", scope: { scopeKind: "ai-reply", quote: "" } },
          {
            transport: async () => {
              called += 1;
              return { answer: "Should not be called" };
            }
          }
        );
        assert.equal(called, 0);
        assert.equal(emptyRes.ok, true);
        assert.equal(emptyRes.scopeFound, false);
        assert.equal(emptyRes.reason, "no-reply-quote");
        assert.equal(emptyRes.aiUsed, false);
        assert.equal(existsSync(join(emptyWs.root, ".zcode")), false);
      } finally {
        emptyWs.cleanup();
      }
    } finally {
      ws.cleanup();
    }
  });
});

describe("Story 16.1 — answerSideChannelQuestion offline, timeout, retry & stubbed transport", () => {
  it("reports no-key honesty and zero fetch calls when AI keys are unset (Row 5)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("fetch must never be called without an AI key");
    };

    try {
      const res = await withEnv(
        { VIBE_DEBRIEF_OPENAI_KEY: undefined, OPENAI_API_KEY: undefined },
        () =>
          answerSideChannelQuestion(ws.root, {
            question: "Walk me through line by line",
            scope: { scopeKind: "file", filePath: "src/backoff.mjs" }
          })
      );

      assert.equal(fetchCalls, 0);
      assert.equal(res.ok, true);
      assert.equal(res.isolated, true);
      assert.equal(res.aiKeyConfigured, false);
      assert.equal(res.aiUsed, false);
      assert.equal(res.aiFallback, false);
      assert.equal(res.aiFallbackReason, null);
      assert.equal(res.retryable, false);
      assert.equal(
        res.statusNotice,
        "No AI model key is configured — showing local facts from your files."
      );
      assert.ok(res.answer.text.length > 0);
      assert.ok(res.answer.factsSummary.length > 0);
      assertSideChannelAnchorsResolve(ws.root, res, "no-key-honesty");
      assertC3Clean(res.statusNotice);
      assertC3Clean(res.answer.text, ["backoff.mjs", "src/backoff.mjs", "retryWithBackoff", "waitForRetry", "retryQueue.mjs"]);
      assertC3Clean(res.answer.factsSummary, ["backoff.mjs", "src/backoff.mjs", "retryWithBackoff", "waitForRetry", "retryQueue.mjs"]);
    } finally {
      globalThis.fetch = origFetch;
      ws.cleanup();
    }
  });

  it("handles timeout, HTTP 500, network error, malformed JSON, and C3 rejection gracefully with Retry intact (Row 6)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    let stubMode = "ok";
    const stub = await startLocalHttpStub(async (_req, res) => {
      if (stubMode === "timeout") {
        await new Promise((r) => setTimeout(r, 350));
        if (!res.writableEnded) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ answer: "Too late" }));
        }
        return;
      }
      if (stubMode === "http-500") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "server error" }));
        return;
      }
      if (stubMode === "bad-json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{bad");
        return;
      }
      if (stubMode === "c3-jargon") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ answer: "Apply STE-80 Rungs Decoder" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "Handles backoff wait cleanly." }) } }] }));
    });

    // Reserve an unreachable port cleanly by closing a temporary server
    const deadStub = await startLocalHttpStub((_req, res) => res.end("{}"));
    const deadBaseUrl = deadStub.baseUrl;
    await deadStub.close();

    try {
      const originalQuestion = "Why does retryWithBackoff cap attempts?";
      const cases = [
        { mode: "timeout", baseUrl: stub.baseUrl, timeoutMs: 80, expectedReason: "timeout", expectedTimedOut: true },
        { mode: "network-error", baseUrl: deadBaseUrl, timeoutMs: 2000, expectedReason: "network-error", expectedTimedOut: false },
        { mode: "http-500", baseUrl: stub.baseUrl, timeoutMs: 2000, expectedReason: "http-error", expectedTimedOut: false },
        { mode: "bad-json", baseUrl: stub.baseUrl, timeoutMs: 2000, expectedReason: "invalid-response", expectedTimedOut: false },
        { mode: "c3-jargon", baseUrl: stub.baseUrl, timeoutMs: 2000, expectedReason: "policy-rejected", expectedTimedOut: false }
      ];

      for (const tc of cases) {
        stubMode = tc.mode;
        const result = await withEnv(
          {
            VIBE_DEBRIEF_OPENAI_KEY: "test-key",
            OPENAI_API_KEY: undefined,
            VIBE_DEBRIEF_OPENAI_BASE_URL: tc.baseUrl
          },
          () =>
            answerSideChannelQuestion(
              ws.root,
              {
                question: originalQuestion,
                timeoutMs: tc.timeoutMs,
                scope: { scopeKind: "file", filePath: "src/backoff.mjs" }
              }
            )
        );

        assert.equal(result.ok, true, `${tc.mode}: must not fail`);
        assert.equal(result.isolated, true);
        assert.equal(result.question, originalQuestion, `${tc.mode}: question must stay intact`);
        assert.equal(result.aiKeyConfigured, true);
        assert.equal(result.aiUsed, false);
        assert.equal(result.aiFallback, true);
        assert.equal(result.aiFallbackReason, tc.expectedReason);
        assert.equal(result.timedOut, tc.expectedTimedOut);
        assert.equal(result.retryable, true);
        assert.ok(result.answer.text.length > 0);
        assert.ok(result.answer.factsSummary.length > 0);
        assert.ok(result.statusNotice);
        assertC3Clean(result.statusNotice);
        assertC3Clean(result.answer.text, ["backoff.mjs", "src/backoff.mjs", "retryWithBackoff", "waitForRetry", "retryQueue.mjs"]);
        assertSideChannelAnchorsResolve(ws.root, result, `fallback-${tc.mode}`);
      }
    } finally {
      await stub.close();
      ws.cleanup();
    }
  });

  it("rejects out-of-workspace, .zcode/, missing target, invalid scope, and empty question without transport or .zcode writes (Row 7)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    let transportCalls = 0;
    const spy = async () => {
      transportCalls += 1;
      return { answer: "unreachable" };
    };

    try {
      const badCases = [
        {
          req: { question: "Why?", scope: { filePath: "../outside.mjs" } },
          expectedReason: "out-of-workspace"
        },
        {
          req: { question: "Why?", scope: ".zcode/vibe-debrief-state.json" },
          expectedReason: "out-of-workspace"
        },
        {
          req: { question: "Why?", scope: "src/missing.mjs" },
          expectedReason: "target-not-found"
        },
        {
          req: { question: "Why?", scope: { scopeKind: "symbol", filePath: "src/backoff.mjs", symbol: "nonExistentSymbol" } },
          expectedReason: "target-not-found"
        },
        {
          req: { question: "Why?", scope: { scopeKind: "unknown-kind", filePath: "src/backoff.mjs" } },
          expectedReason: "invalid-scope"
        },
        {
          req: { question: "Why?", scope: null },
          expectedReason: "invalid-scope"
        },
        {
          req: { mode: "ask", question: "   ", scope: { scopeKind: "file", filePath: "src/backoff.mjs" } },
          expectedReason: "empty-question"
        }
      ];

      for (const bc of badCases) {
        const res = await answerSideChannelQuestion(ws.root, bc.req, { transport: spy });
        assert.equal(res.ok, false, `Expected ok:false for ${bc.expectedReason}`);
        assert.equal(res.isolated, true);
        assert.equal(res.reason, bc.expectedReason);
        assert.deepEqual(res.anchors, []);
        assert.equal(res.aiUsed, false);
      }

      assert.equal(transportCalls, 0);
      assert.equal(existsSync(join(ws.root, ".zcode")), false);
    } finally {
      ws.cleanup();
    }
  });

  it("spawns zero git subprocesses on a git-less workspace under GIT_TRACE (Row 8)", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    const home = createTempHome();
    const traceLog = join(home.root, "git-trace.log");

    try {
      const mcpRes = await runMcpServer({
        cwd: ws.root,
        env: {
          ...home.env,
          ZCODE_WORKSPACE_ROOT: ws.root,
          ZCODE_PROJECT_DIR: ws.root,
          CLAUDE_PROJECT_DIR: ws.root,
          GIT_TRACE: traceLog,
          VIBE_DEBRIEF_OPENAI_KEY: "",
          OPENAI_API_KEY: ""
        },
        messages: [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: {
                explainRequest: {
                  mode: "ask",
                  persistHistory: false,
                  question: "Walk me through line by line",
                  scope: { scopeKind: "file", filePath: "src/backoff.mjs" }
                }
              }
            }
          },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: {
                explainRequest: {
                  mode: "ask",
                  persistHistory: false,
                  question: "Why is this needed?",
                  scope: { scopeKind: "symbol", symbol: "runQueuedJob" }
                }
              }
            }
          },
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: {
                explainRequest: {
                  mode: "ask",
                  persistHistory: false,
                  question: "Explain this reply",
                  scope: { scopeKind: "ai-reply", quote: "Look at src/backoff.mjs:2." }
                }
              }
            }
          }
        ]
      });

      assert.equal(mcpRes.exitCode, 0, mcpRes.stderr);
      const frames = parseJsonLines(mcpRes.stdout);
      assert.equal(frames.length, 3);
      for (const id of [1, 2, 3]) {
        const frame = frames.find((f) => f.id === id);
        assert.ok(frame, `Missing frame for id ${id}`);
        const er = frame.result.structuredContent.explainResult;
        assert.equal(er.ok, true);
        assert.equal(er.isolated, true);
        assertSideChannelAnchorsResolve(ws.root, er, `gitless-${frame.id}`);
      }

      const traceContent = existsSync(traceLog) ? readFileSync(traceLog, "utf8").trim() : "";
      assert.equal(traceContent, "", `Expected zero git spawns under GIT_TRACE, got:\n${traceContent}`);
      assert.equal(existsSync(join(ws.root, ".zcode")), false);
    } finally {
      home.cleanup();
      ws.cleanup();
    }
  });
});

describe("Story 16.1 — FR-12 end-to-end MCP stdio + hook-runner round-trip isolation (Row 9)", () => {
  it("keeps main-thread state byte-identical across hook-runner -> mcp-server side-channel round trips and preserves agentPublishedThisTurn", { skip: needsGit }, async () => {
    const repo = createTempGitWorkspace({ files: createSideChannelFiles() });
    const home = createTempHome();
    const capturedHttpRequests = [];

    const stub = await startLocalHttpStub(async (_req, res, rawBody) => {
      capturedHttpRequests.push(JSON.parse(rawBody));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: "retryWithBackoff in src/backoff.mjs:2 doubles delay up to 6 tries."
                })
              }
            }
          ]
        })
      );
    });

    const hookEnv = {
      ...home.env,
      ZCODE_WORKSPACE_ROOT: repo.root,
      ZCODE_PROJECT_DIR: repo.root,
      CLAUDE_PROJECT_DIR: repo.root
    };

    try {
      // Turn 1: Real hook lifecycle populates lastUserPrompt, recentTouchedFiles, lastAssistantMessage, turnCount
      const h1 = await runHookRunner("session-start", { cwd: repo.root }, { cwd: repo.root, env: hookEnv });
      assert.equal(h1.exitCode, 0);

      const h2 = await runHookRunner(
        "user-prompt",
        { cwd: repo.root, prompt: "SECRET_MAIN_THREAD_PROMPT: update backoff logic" },
        { cwd: repo.root, env: hookEnv }
      );
      assert.equal(h2.exitCode, 0);

      const h3 = await runHookRunner(
        "post-tool",
        { cwd: repo.root, tool_name: "Edit", tool_input: { file_path: join(repo.root, "src", "backoff.mjs") } },
        { cwd: repo.root, env: hookEnv }
      );
      assert.equal(h3.exitCode, 0);

      const h4 = await runHookRunner(
        "stop",
        {
          cwd: repo.root,
          last_assistant_message: "Updated retryWithBackoff in src/backoff.mjs:2 to cap retries. SECRET_MAIN_THREAD_ASSISTANT_REPLY"
        },
        { cwd: repo.root, env: hookEnv }
      );
      assert.equal(h4.exitCode, 0);

      // Turn 2: Real vibe_debrief_publish sets agentPublishedThisTurn: true (preserving lastAssistantMessage)
      const h5 = await runHookRunner(
        "user-prompt",
        { cwd: repo.root, prompt: "SECRET_MAIN_THREAD_PROMPT: publish milestone" },
        { cwd: repo.root, env: hookEnv }
      );
      assert.equal(h5.exitCode, 0);

      const pubRes = await runMcpServer({
        cwd: repo.root,
        env: { ...hookEnv, VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" },
        messages: [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "vibe_debrief_publish",
              arguments: {
                responseType: "implementation",
                moment: "user-pull",
                tldrHeadline: "AGENT_PUBLISHED_HEADLINE_CANARY",
                touchedFiles: ["src/backoff.mjs"]
              }
            }
          }
        ]
      });
      assert.equal(pubRes.exitCode, 0, pubRes.stderr);

      const preState = loadPersistedState(repo.root);
      assert.equal(preState.agentPublishedThisTurn, true);
      assert.match(preState.lastAssistantMessage, /SECRET_MAIN_THREAD_ASSISTANT_REPLY/);

      // Also exercise index/atlas byte-identity check by running atlas_scan before snapshot
      const atlasRes = await runMcpServer({
        cwd: repo.root,
        env: { ...hookEnv, VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" },
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vibe_debrief_atlas_scan", arguments: { scope: "1-hop" } } }
        ]
      });
      assert.equal(atlasRes.exitCode, 0, atlasRes.stderr);

      // Snapshot raw disk state + routine get_state BEFORE side-channel round trips
      const beforeSnapshot = snapshotMainThreadState(repo.root);
      const beforeRoutineMcp = await runMcpServer({
        cwd: repo.root,
        env: { ...hookEnv, VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" },
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vibe_debrief_get_state", arguments: {} } }
        ]
      });
      assert.equal(beforeRoutineMcp.exitCode, 0, beforeRoutineMcp.stderr);
      const beforeRoutineJson = beforeRoutineMcp.stdout;
      assert.equal(beforeRoutineJson.includes("SECRET_MAIN_THREAD_ASSISTANT_REPLY"), false);
      assert.equal(beforeRoutineJson.includes("SECRET_MAIN_THREAD_PROMPT"), false);

      // Execute full side-channel MCP round trips (file scope + on-click ai-reply scope) against local HTTP stub
      const drawerQuestionFile = "DRAWER_Q_FILE: Why does retryWithBackoff cap attempts?";
      const drawerQuestionReply = "DRAWER_Q_REPLY: Why mention line 2 here?";

      const sideMcp = await runMcpServer({
        cwd: repo.root,
        env: {
          ...hookEnv,
          VIBE_DEBRIEF_OPENAI_KEY: "test-key",
          OPENAI_API_KEY: "",
          VIBE_DEBRIEF_OPENAI_BASE_URL: stub.baseUrl
        },
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: {
                explainRequest: {
                  mode: "ask",
                  question: drawerQuestionFile,
                  scope: { scopeKind: "file", filePath: "src/backoff.mjs" }
                }
              }
            }
          },
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: {
                explainRequest: {
                  mode: "ask",
                  question: drawerQuestionReply,
                  scope: { scopeKind: "ai-reply" }
                }
              }
            }
          },
          {
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: { name: "vibe_debrief_get_state", arguments: {} }
          }
        ]
      });
      assert.equal(sideMcp.exitCode, 0, sideMcp.stderr);
      const frames = parseJsonLines(sideMcp.stdout);
      assert.equal(frames.length, 4);

      const listFrame = frames.find((f) => f.id === 1);
      const fileExplainFrame = frames.find((f) => f.id === 2);
      const replyExplainFrame = frames.find((f) => f.id === 3);
      const routineAfterFrame = frames.find((f) => f.id === 4);
      assert.ok(listFrame && fileExplainFrame && replyExplainFrame && routineAfterFrame);

      // 1. tools/list preserves 10 tools & readOnlyHint on get_state
      const tools = listFrame.result.tools;
      assert.equal(tools.length, 10);
      const getStateTool = tools.find((t) => t.name === "vibe_debrief_get_state");
      assert.deepEqual(getStateTool.annotations, { readOnlyHint: true });
      assert.ok(getStateTool.inputSchema.properties.explainRequest);

      // 2. Both side-channel responses succeeded in isolation with valid disk anchors
      for (const [label, frame] of [
        ["file", fileExplainFrame],
        ["ai-reply", replyExplainFrame]
      ]) {
        const sc = frame.result.structuredContent;
        assert.equal(sc.schemaVersion, 1);
        assert.equal(sc.isolated, true);
        assert.equal(sc.explainResult.ok, true);
        assert.equal(sc.explainResult.isolated, true);
        assert.equal(sc.explainResult.aiUsed, true);
        assertSideChannelAnchorsResolve(repo.root, sc.explainResult, `mcp-side-channel-${label}`);
      }

      // 3. HTTP stub received ONLY scoped payloads — zero main-thread prompts, unrelated files, or non-ai-reply assistant text
      assert.equal(capturedHttpRequests.length, 2);
      const reqFile = capturedHttpRequests.find((r) => JSON.stringify(r).includes(drawerQuestionFile));
      const reqReply = capturedHttpRequests.find((r) => JSON.stringify(r).includes(drawerQuestionReply));
      assert.ok(reqFile && reqReply, "HTTP stub must receive both scoped requests");
      const req1Str = JSON.stringify(reqFile);
      assert.ok(req1Str.includes(drawerQuestionFile));
      assert.ok(req1Str.includes("src/backoff.mjs"));
      for (const secret of [
        "SECRET_MAIN_THREAD_PROMPT",
        "SECRET_MAIN_THREAD_ASSISTANT_REPLY",
        "SECRET_UNRELATED_FILE_CONTENT",
        "AGENT_PUBLISHED_HEADLINE_CANARY"
      ]) {
        assert.equal(req1Str.includes(secret), false, `File-scope HTTP request leaked ${secret}`);
      }

      const req2Str = JSON.stringify(reqReply);
      assert.ok(req2Str.includes(drawerQuestionReply));
      assert.ok(req2Str.includes("SECRET_MAIN_THREAD_ASSISTANT_REPLY"));
      for (const secret of [
        "SECRET_MAIN_THREAD_PROMPT",
        "SECRET_UNRELATED_FILE_CONTENT",
        "AGENT_PUBLISHED_HEADLINE_CANARY"
      ]) {
        assert.equal(req2Str.includes(secret), false, `ai-reply HTTP request leaked ${secret}`);
      }

      // 4. All 14 MAIN_THREAD_STATE_KEYS + index/atlas remain 100% byte-identical while sideChannelHistory persists atomically (Story 16.3)
      const afterSnapshot = snapshotMainThreadState(repo.root);
      assertMainThreadStateByteIdentical(beforeSnapshot, afterSnapshot, "mcp-side-channel-round-trip", {
        strictStateFileBytes: false
      });
      const persistedHistory = listSideChannelHistory(repo.root);
      assert.equal(persistedHistory.length, 2, "MCP side-channel asks must persist atomically");
      assert.equal(persistedHistory[0].question, drawerQuestionReply);
      assert.match(persistedHistory[0].scope.quote || "", /SECRET_MAIN_THREAD_ASSISTANT_REPLY/);
      assert.equal(persistedHistory[1].question, drawerQuestionFile);

      // 5. Routine vibe_debrief_get_state({}) AFTER contains zero sideChannelHistory & zero side-channel / quote text (SM-5)
      assert.equal("sideChannelHistory" in routineAfterFrame.result.structuredContent, false);
      const afterRoutineStr = JSON.stringify(routineAfterFrame.result.structuredContent);
      assert.equal(afterRoutineStr.includes("sideChannelHistory"), false);
      assert.equal(afterRoutineStr.includes(drawerQuestionFile), false);
      assert.equal(afterRoutineStr.includes(drawerQuestionReply), false);
      assert.equal(afterRoutineStr.includes("SECRET_MAIN_THREAD_ASSISTANT_REPLY"), false);
      assert.equal(afterRoutineStr.includes("SECRET_MAIN_THREAD_PROMPT"), false);
      assert.equal(afterRoutineStr.includes("doubles delay up to 6 tries"), false);

      // 5b. Fresh restarted MCP server pulls persisted history via mode:"history" without mutating MAIN_THREAD_STATE_KEYS
      const restartHistoryMcp = await runMcpServer({
        cwd: repo.root,
        env: { ...hookEnv, VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" },
        messages: [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "vibe_debrief_get_state", arguments: { explainRequest: { mode: "history" } } }
          }
        ]
      });
      assert.equal(restartHistoryMcp.exitCode, 0, restartHistoryMcp.stderr);
      const restartHistoryFrame = parseJsonLines(restartHistoryMcp.stdout)[0];
      assert.equal(restartHistoryFrame.result.structuredContent.isolated, true);
      assert.equal(restartHistoryFrame.result.structuredContent.explainResult.mode, "history");
      assert.equal(restartHistoryFrame.result.structuredContent.explainResult.history.length, 2);
      const afterRestartSnapshot = snapshotMainThreadState(repo.root);
      assertMainThreadStateByteIdentical(beforeSnapshot, afterRestartSnapshot, "mcp-side-channel-history-restart", {
        strictStateFileBytes: false
      });

      // 6. Subsequent stop hook on agentPublishedThisTurn: true workspace preserves agent-published debrief without seeing drawer questions
      const hStopAfter = await runHookRunner(
        "stop",
        { cwd: repo.root, last_assistant_message: "Main turn follow-up complete." },
        { cwd: repo.root, env: hookEnv }
      );
      assert.equal(hStopAfter.exitCode, 0);
      assert.equal(hStopAfter.stdout.includes(drawerQuestionFile), false);
      assert.equal(hStopAfter.stdout.includes(drawerQuestionReply), false);
      const postStopState = loadPersistedState(repo.root);
      assert.equal(postStopState.currentDebrief.tldrHeadline, "AGENT_PUBLISHED_HEADLINE_CANARY");
      const { sideChannelHistory: postStopSideHistory, ...mainThreadAfterStop } = postStopState;
      assert.equal(postStopSideHistory.length, 2, "Stop hook must not drop persisted sideChannelHistory");
      assert.equal(
        JSON.stringify(mainThreadAfterStop).includes(drawerQuestionFile),
        false,
        "Stop hook main-thread state must never contain drawer questions"
      );
      assert.equal(
        JSON.stringify(mainThreadAfterStop).includes(drawerQuestionReply),
        false,
        "Stop hook main-thread state must never contain drawer questions"
      );
    } finally {
      await stub.close();
      home.cleanup();
      repo.cleanup();
    }
  });
});

describe("Story 16.3 — sideChannelHistory SM-5 & SM-6 isolation across buildFullPanelState, publish & hooks", () => {
  it("never echoes sideChannelHistory questions, answers, or quotes into buildFullPanelState, routine get_state, publish, or hooks", async () => {
    const ws = createTempWorkspace({ files: createSideChannelFiles() });
    const home = createTempHome();
    try {
      const canaryQ = "CANARY_SIDE_Q_ISOLATION";
      const canaryA = "CANARY_SIDE_A_ISOLATION";
      const canaryQuote = "CANARY_REPLY_QUOTE_ISOLATION";
      savePersistedState(ws.root, {
        sideChannelHistory: [
          {
            id: "sc-canary-1",
            createdAt: "2026-12-02T11:00:00.000Z",
            question: canaryQ,
            answer: canaryA,
            factsSummary: "Facts canary",
            anchors: [{ filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2" }],
            scope: {
              scopeKind: "ai-reply",
              title: "Latest AI reply",
              filePath: "src/backoff.mjs",
              line: 2,
              anchorRef: "src/backoff.mjs:2",
              quote: canaryQuote,
              quoteSource: "last-assistant-message"
            },
            aiUsed: false,
            aiKeyConfigured: false,
            sourceKind: "local-facts"
          }
        ]
      });

      const panelState = buildFullPanelState(ws.root);
      assert.equal("sideChannelHistory" in panelState, false);
      const panelStr = JSON.stringify(panelState);
      for (const secret of [canaryQ, canaryA, canaryQuote, "sideChannelHistory"]) {
        assert.equal(panelStr.includes(secret), false, `buildFullPanelState leaked ${secret}`);
      }

      const env = {
        ...home.env,
        ZCODE_WORKSPACE_ROOT: ws.root,
        ZCODE_PROJECT_DIR: ws.root,
        CLAUDE_PROJECT_DIR: ws.root,
        VIBE_DEBRIEF_OPENAI_KEY: "",
        OPENAI_API_KEY: ""
      };
      const mcpRes = await runMcpServer({
        cwd: ws.root,
        env,
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vibe_debrief_get_state", arguments: {} } },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "vibe_debrief_publish",
              arguments: {
                moment: "user-pull",
                responseType: "implementation",
                tldrHeadline: "Clean public update.",
                realWorldAnalogy: "Like a clean storefront window.",
                touchedFiles: ["src/backoff.mjs"]
              }
            }
          }
        ]
      });
      assert.equal(mcpRes.exitCode, 0, mcpRes.stderr);
      for (const secret of [canaryQ, canaryA, canaryQuote, "sideChannelHistory"]) {
        assert.equal(mcpRes.stdout.includes(secret), false, `MCP routine/publish output leaked ${secret}`);
      }

      for (const [mode, payload] of [
        ["session-start", { cwd: ws.root }],
        ["user-prompt", { cwd: ws.root, prompt: "Check backoff" }],
        ["stop", { cwd: ws.root, last_assistant_message: "Finished checking backoff." }]
      ]) {
        const hookRes = await runHookRunner(mode, payload, { cwd: ws.root, env });
        assert.equal(hookRes.exitCode, 0, hookRes.stderr);
        for (const secret of [canaryQ, canaryA, canaryQuote, "sideChannelHistory"]) {
          assert.equal(hookRes.stdout.includes(secret), false, `Hook ${mode} leaked ${secret}`);
        }
      }
      assert.equal(listSideChannelHistory(ws.root).length, 1);
    } finally {
      home.cleanup();
      ws.cleanup();
    }
  });
});
