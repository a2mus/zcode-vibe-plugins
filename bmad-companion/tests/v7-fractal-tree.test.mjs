import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildTaskQueueView,
  loadPersistedState,
  manageBmadTaskQueue,
  parseCodeReviewBlock,
  reconcileWorkspaceTrackers,
  reconcileWorkspaceTrackersLocked,
  savePersistedState,
  scanBmadWorkspace,
  sortStoriesByDependencies,
  statusToLifecycleState
} from "../scripts/bmad-engine.mjs";
import { parseTypedFrontmatter } from "../scripts/v7-tree.mjs";
import { createTempWorkspaceTracker, REPO_ROOT, runMcpServer, seedV7SkillRoots } from "./helpers.mjs";

const workspaces = createTempWorkspaceTracker(afterEach);

function seedV7Base(ws, extraFiles = {}) {
  ws.write("_bmad/config.toml", '[core]\nproject_name = "V7TreeDemo"\noutput_folder = "{project-root}/_bmad-output"\n');
  seedV7SkillRoots(ws, {
    withSymlink: false,
    skills: [
      "bmad",
      "bmad-agent-po",
      "bmad-agent-dev",
      "bmad-build",
      "bmad-build-auto",
      "bmad-code-review",
      "bmad-walkthrough",
      "bmad-facilitate",
      "bmad-retrospective",
      "bmad-project-context"
    ]
  });
  for (const [rel, content] of Object.entries(extraFiles)) {
    ws.write(rel, content);
  }
}

describe("E03 v7 4-altitude fractal tree, built lifecycle & dependency reconciliation", () => {
  it("keeps built distinct from done (awaiting sign-off) across scan, metrics, recommendations, and reconcile", () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      "_bmad-output/initiative-alpha/initiative-alpha.md": "---\ntitle: Alpha\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-alpha/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-core"\ntitle = "Core"\n',
      "_bmad-output/initiative-alpha/tickets/epic-core/epic-core.md": "---\ntype: epic\ntitle: Core\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-alpha/tickets/epic-core/tickets/tickets.toml": [
        "[[entry]]",
        "id = 1",
        'type = "story"',
        'title = "Built Story Awaiting Sign-Off"',
        'verify = "Run unit tests"',
        "",
        "[[entry]]",
        "id = 2",
        'type = "story"',
        'title = "Signed Off Done Story"',
        'verify = "Run unit tests"'
      ].join("\n") + "\n",
      "_bmad-output/initiative-alpha/tickets/epic-core/tickets/story-built-story-awaiting-sign-off-plan.md": [
        "---",
        'title: "Built Story Awaiting Sign-Off"',
        "ticket: 1",
        "status: built",
        "---",
        "Implemented."
      ].join("\n") + "\n",
      "_bmad-output/initiative-alpha/tickets/epic-core/tickets/story-signed-off-done-story-plan.md": [
        "---",
        'title: "Signed Off Done Story"',
        "ticket: 2",
        "status: done",
        "---",
        "Signed off."
      ].join("\n") + "\n",
      "_bmad-output/initiative-alpha/tickets/epic-core/epic-core-retrospective.md": "# Core Retrospective\n",
      "_bmad-output/implementation-artifacts/report-1-1-built.md": "---\nticket: 1\ncontainer: epic-core\nfailCount: 0\npassCount: 5\n---\nTotal: 5, Passed: 5, Failed: 0\n"
    });

    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    const epic = scan.epics.find((e) => e.slug === "epic-core");
    assert.ok(epic);
    const builtStory = epic.stories.find((s) => s.id === "1.1");
    const doneStory = epic.stories.find((s) => s.id === "1.2");

    assert.equal(builtStory.declaredStatus, "built");
    assert.equal(builtStory.smartStatus, "built");
    assert.equal(builtStory.lifecycleState, "review");
    assert.equal(builtStory.awaitingSignOff, true);
    assert.equal(statusToLifecycleState("built"), "review");
    assert.equal(statusToLifecycleState("done"), "done");

    assert.equal(doneStory.smartStatus, "done");
    assert.equal(doneStory.awaitingSignOff, false);

    assert.equal(scan.metrics.builtStories, 1);
    assert.equal(scan.metrics.declaredDoneStories, 1);
    assert.equal(scan.metrics.smartDoneStories, 1);
    assert.equal(scan.metrics.smartOverallPct, 50);

    const signOffRec = scan.recommendations.find((r) => /Sign Off Built Story/i.test(r.title));
    assert.ok(signOffRec, "expected sign-off recommendation for built story");
    assert.ok(
      signOffRec.skill === "/bmad-walkthrough" || signOffRec.skill === "/bmad-code-review",
      `expected walkthrough/code-review skill, got ${signOffRec.skill}`
    );
    assert.ok(
      !scan.recommendations.some((r) => r.skill === "/bmad-build" && r.fullCommand.includes("Built Story Awaiting Sign-Off")),
      "built story must not be recommended for /bmad-build"
    );

    // Reconcile must never auto-promote built -> done
    const rec = reconcileWorkspaceTrackers(ws.root);
    assert.equal(rec.skippedBuiltCount, 1);
    assert.ok(rec.builtStories.includes("epic-core#1"));
    assert.match(
      ws.read("_bmad-output/initiative-alpha/tickets/epic-core/tickets/story-built-story-awaiting-sign-off-plan.md"),
      /status: built/
    );
  });

  it("scans all 4 altitudes (program-*, initiative-*, standalone epic-*, backlog/) and joins paired leaf+plan without phantom duplicates", () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      // 1. program-* with [[initiative]]
      "_bmad-output/program-p/program-p.md": "---\ntype: program\ntitle: Program P\nstatus: in-progress\n---\n",
      "_bmad-output/program-p/tickets/tickets.toml": '[[initiative]]\nid = 1\nslug = "initiative-sub"\ntitle = "Sub Initiative"\n',
      "_bmad-output/program-p/tickets/initiative-sub/initiative-sub.md": "---\ntype: initiative\ntitle: Sub Initiative\nstatus: in-progress\n---\n",
      "_bmad-output/program-p/tickets/initiative-sub/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-prog"\ntitle = "Prog Epic"\n',
      "_bmad-output/program-p/tickets/initiative-sub/tickets/epic-prog/epic-prog.md": "---\ntype: epic\ntitle: Prog Epic\nstatus: in-progress\n---\n",
      "_bmad-output/program-p/tickets/initiative-sub/tickets/epic-prog/tickets/tickets.toml": '[[entry]]\nid = "6a"\ntype = "story"\ntitle = "Program Story"\n',
      "_bmad-output/program-p/tickets/initiative-sub/tickets/epic-prog/tickets/story-program-story.md": "---\nid: 6a\ntype: story\ntitle: Program Story\n---\n",
      "_bmad-output/program-p/tickets/initiative-sub/tickets/epic-prog/tickets/story-program-story-plan.md": "---\nticket: 6a\nstatus: in-progress\n---\n",
      // 2. initiative-* with paired leaf + plan
      "_bmad-output/initiative-direct/initiative-direct.md": "---\ntype: initiative\ntitle: Direct Init\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-direct/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-direct"\ntitle = "Direct Epic"\n',
      "_bmad-output/initiative-direct/tickets/epic-direct/epic-direct.md": "---\ntype: epic\ntitle: Direct Epic\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-direct/tickets/epic-direct/tickets/tickets.toml": '[[entry]]\nid = 1\ntype = "story"\ntitle = "Paired Leaf Story"\n',
      "_bmad-output/initiative-direct/tickets/epic-direct/tickets/story-paired-leaf-story.md": "---\nid: 1\ntype: story\ntitle: Paired Leaf Story\n---\n",
      "_bmad-output/initiative-direct/tickets/epic-direct/tickets/story-paired-leaf-story-plan.md": "---\nticket: 1\nstatus: done\n---\n",
      // 3. standalone epic-*
      "_bmad-output/epic-solo/epic-solo.md": "---\ntype: epic\ntitle: Solo Epic\nstatus: in-progress\n---\n",
      "_bmad-output/epic-solo/tickets/tickets.toml": '[[entry]]\nid = 1\ntype = "spike"\ntitle = "Solo Spike"\n',
      "_bmad-output/epic-solo/tickets/plan-1-solo-spike.md": "---\nticket: 1\nstatus: ready-for-dev\n---\n",
      // 4. backlog/
      "_bmad-output/backlog/story-quick.md": "---\ntype: story\ntitle: Backlog Quick Story\nstatus: ready-for-dev\n---\n",
      "_bmad-output/backlog/story-quick-plan.md": "---\nticket: story-quick\nstatus: built\n---\n"
    });

    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });

    const progInit = scan.initiatives.find((i) => i.id === "program-p");
    const directInit = scan.initiatives.find((i) => i.id === "initiative-direct");
    assert.equal(progInit?.containerType, "program");
    assert.equal(directInit?.containerType, "initiative");

    const progEpic = scan.epics.find((e) => e.slug === "epic-prog");
    const directEpic = scan.epics.find((e) => e.slug === "epic-direct");
    const soloEpic = scan.epics.find((e) => e.slug === "epic-solo");
    const backlogEpic = scan.epics.find((e) => e.slug === "backlog");

    assert.equal(progEpic?.containerType, "program");
    assert.equal(progEpic?.stories.length, 1, "program paired leaf+plan must emit 1 story");
    assert.equal(progEpic?.stories[0].entryId, "6a");

    assert.equal(directEpic?.containerType, "initiative");
    assert.equal(directEpic?.stories.length, 1, "initiative paired leaf+plan must emit 1 story (no phantom duplicate)");
    assert.equal(directEpic?.stories[0].smartStatus, "done");

    assert.equal(soloEpic?.containerType, "epic");
    assert.equal(soloEpic?.stories.length, 1);

    assert.equal(backlogEpic?.containerType, "backlog");
    assert.equal(backlogEpic?.stories.length, 1, "backlog leaf+plan must join into 1 story");
    assert.equal(backlogEpic?.stories[0].smartStatus, "built");
  });

  it("gates refined: false epics to Epic Inception in recommendations and queue add-epic", () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      "_bmad-output/initiative-gate/initiative-gate.md": "---\ntitle: Gate\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-gate/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-unrefined"\ntitle = "Unrefined Epic"\n',
      "_bmad-output/initiative-gate/tickets/epic-unrefined/epic-unrefined.md": "---\ntype: epic\ntitle: Unrefined Epic\nstatus: in-progress\nrefined: false\n---\n",
      "_bmad-output/initiative-gate/tickets/epic-unrefined/tickets/tickets.toml": '[[entry]]\nid = 1\ntype = "story"\ntitle = "Provisional Entry"\n'
    });

    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    const epic = scan.epics.find((e) => e.slug === "epic-unrefined");
    assert.equal(epic.refined, false);
    assert.equal(scan.metrics.unrefinedEpics, 1);

    const inceptionRec = scan.recommendations.find((r) => /Epic Inception/i.test(r.title));
    assert.ok(inceptionRec, "expected Epic Inception recommendation");
    assert.equal(inceptionRec.skill, "/bmad-agent-po");
    assert.ok(
      !scan.recommendations.some((r) => r.skill === "/bmad-build" && r.fullCommand.includes("Provisional Entry")),
      "provisional entry in refined:false epic must not emit /bmad-build"
    );

    const queued = manageBmadTaskQueue(ws.root, { action: "add-epic", epicSlug: "epic-unrefined" });
    assert.equal(queued.taskQueue.items.length, 1);
    assert.equal(queued.taskQueue.items[0].skill, "/bmad-agent-po");
    assert.match(queued.taskQueue.items[0].title, /Epic Inception/);
  });

  it("resolves after/blocks blockers, cycles safely, orders add-epic topologically, and skips blocked nextQueuedTask", () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      "_bmad-output/initiative-deps/initiative-deps.md": "---\ntitle: Deps\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-deps/tickets/tickets.toml": [
        "[[epic]]",
        "id = 1",
        'slug = "epic-first"',
        'title = "First Epic"',
        "",
        "[[epic]]",
        "id = 2",
        'slug = "epic-second"',
        'title = "Second Epic"',
        "after = [{ epic = 1 }]"
      ].join("\n") + "\n",
      "_bmad-output/initiative-deps/tickets/epic-first/epic-first.md": "---\ntype: epic\ntitle: First Epic\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-deps/tickets/epic-first/tickets/tickets.toml": [
        "[[entry]]",
        "id = 2",
        'type = "story"',
        'title = "Dependent Second"',
        "after = [1]",
        "",
        "[[entry]]",
        "id = 1",
        'type = "story"',
        'title = "Prerequisite First"',
        "after = []"
      ].join("\n") + "\n",
      "_bmad-output/initiative-deps/tickets/epic-second/epic-second.md": "---\ntype: epic\ntitle: Second Epic\nstatus: in-progress\nafter: [epic-first]\n---\n",
      "_bmad-output/initiative-deps/tickets/epic-second/tickets/tickets.toml": [
        "[[entry]]",
        "id = 1",
        'type = "story"',
        'title = "Cross Epic Blocked"',
        'after = ["1.1"]'
      ].join("\n") + "\n"
    });

    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    const e1 = scan.epics.find((e) => e.slug === "epic-first");
    const e2 = scan.epics.find((e) => e.slug === "epic-second");
    const s11 = e1.stories.find((s) => s.id === "1.1");
    const s12 = e1.stories.find((s) => s.id === "1.2");
    const s21 = e2.stories.find((s) => s.id === "2.1");

    assert.ok(s11.blocks.includes("1.2"));
    assert.ok(s11.blocks.includes("2.1"));
    assert.equal(s11.isBlocked, false);
    assert.equal(s12.isBlocked, true);
    assert.deepEqual(s12.waitingOn, ["1.1"]);
    assert.equal(e2.isBlocked, true);
    assert.equal(s21.isBlocked, true);
    assert.equal(scan.metrics.blockedStories, 2);

    // add-epic topologically puts 1.1 before 1.2 even though 2 was declared first in TOML
    const qRes = manageBmadTaskQueue(ws.root, {
      action: "add-epic",
      epicSlug: "epic-first",
      splitPlanBuild: false
    });
    assert.deepEqual(
      qRes.taskQueue.items.map((it) => it.storyId),
      ["1.1", "1.2"]
    );
    assert.equal(qRes.taskQueue.nextQueuedTask.storyId, "1.1");

    // If blocked item is first in queue, nextQueuedTask picks the unblocked item
    manageBmadTaskQueue(ws.root, { action: "reorder", taskId: qRes.taskQueue.items[1].id, direction: "up" });
    const reorderedView = buildTaskQueueView(loadPersistedState(ws.root).taskQueue, [...e1.stories, ...e2.stories], []);
    assert.equal(reorderedView.items[0].storyId, "1.2");
    assert.equal(reorderedView.items[0].isBlocked, true);
    assert.equal(reorderedView.nextQueuedTask.storyId, "1.1");

    // Cycle safety
    const cyclic = [
      { id: "1.1", entryId: 1, epicSlug: "epic-c", after: [2] },
      { id: "1.2", entryId: 2, epicSlug: "epic-c", after: [1] }
    ];
    const sorted = sortStoriesByDependencies(cyclic);
    assert.equal(sorted.length, 2);
  });

  it("surfaces hitl flags, tail >30KB ## Code Review blocks, and read-only tracker_id/tracker_status", () => {
    const ws = workspaces.create();
    const padding = `${"Detail line for long plan file.\n".repeat(1200)}`;
    const planContent = [
      "---",
      'title: "HITL Reviewed Story"',
      "ticket: 1",
      "status: built",
      'tracker_id: "LIN-142"',
      'tracker_status: "review"',
      "---",
      padding,
      "## Code Review",
      "### 2026-12-02",
      "- [ ] [Review][Decision] Pick sync strategy — Options: A or B. Recommended: A.",
      "- [ ] [Review][Patch] Guard null input [scripts/v7-tree.mjs:42]",
      "- [x] [Review][Defer] Pre-existing edge case [scripts/bmad-engine.mjs:10] — deferred: pre-existing"
    ].join("\n") + "\n";

    assert.ok(Buffer.byteLength(planContent, "utf8") > 30 * 1024, "fixture plan must exceed 30KB");

    seedV7Base(ws, {
      "_bmad-output/initiative-meta/initiative-meta.md": "---\ntitle: Meta\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-meta/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-meta"\ntitle = "Meta Epic"\n',
      "_bmad-output/initiative-meta/tickets/epic-meta/epic-meta.md": '---\ntype: epic\ntitle: Meta Epic\nstatus: in-progress\ntracker_id: "LIN-100"\ntracker_status: "in-progress"\n---\n',
      "_bmad-output/initiative-meta/tickets/epic-meta/tickets/tickets.toml": [
        "[[entry]]",
        "id = 1",
        'type = "story"',
        'title = "HITL Reviewed Story"',
        "hitl = false"
      ].join("\n") + "\n",
      "_bmad-output/initiative-meta/tickets/epic-meta/tickets/story-hitl-reviewed-story.md": [
        "---",
        "id: 1",
        "type: story",
        "hitl: true",
        'tracker_id: "LIN-142"',
        'tracker_status: "review"',
        "---"
      ].join("\n") + "\n",
      "_bmad-output/initiative-meta/tickets/epic-meta/tickets/story-hitl-reviewed-story-plan.md": planContent
    });

    const directReview = parseCodeReviewBlock("", ws.path("_bmad-output/initiative-meta/tickets/epic-meta/tickets/story-hitl-reviewed-story-plan.md"));
    assert.equal(directReview.hasCodeReviewSection, true);
    assert.equal(directReview.openCount, 2);
    assert.equal(directReview.decisionCount, 1);
    assert.equal(directReview.patchCount, 1);
    assert.equal(directReview.deferredCount, 1);

    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    const epic = scan.epics.find((e) => e.slug === "epic-meta");
    const story = epic.stories[0];

    assert.equal(epic.trackerId, "LIN-100");
    assert.equal(epic.trackerStatus, "in-progress");
    assert.equal(story.hitl, true, "leaf hitl: true overrides entry hitl: false");
    assert.equal(story.trackerId, "LIN-142");
    assert.equal(story.trackerStatus, "review");
    assert.equal(story.reviewFindings.openCount, 2);
    assert.equal(scan.metrics.hitlStories, 1);
    assert.equal(scan.metrics.openReviewFindingsCount, 2);

    const rec = scan.recommendations.find((r) => /Review Built Story Findings/i.test(r.title));
    assert.ok(rec);
    assert.match(rec.badge, /HITL Gate/);
    assert.match(rec.rationale, /2 open Code Review finding/);
  });

  it("reconciles v7 plan-*.md with .bak safety via lock without modifying tickets.toml, and marks v7 build completion as built", async () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      "_bmad-output/initiative-rec/initiative-rec.md": "---\ntitle: Rec\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-rec/tickets/tickets.toml": '[[epic]]\nid = 1\nslug = "epic-rec"\ntitle = "Rec Epic"\n',
      "_bmad-output/initiative-rec/tickets/epic-rec/epic-rec.md": "---\ntype: epic\ntitle: Rec Epic\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml": [
        "[[entry]]",
        "id = 1",
        'type = "story"',
        'title = "Build Then Sign Off"',
        'verify = "Run checks"'
      ].join("\n") + "\n",
      "_bmad-output/initiative-rec/tickets/epic-rec/tickets/plan-1-build-then-sign-off.md": [
        "---",
        'title: "Build Then Sign Off"',
        "ticket: 1",
        "status: in-progress",
        'tracker_id: "GH-77"',
        "---",
        "",
        "## Plan",
        "Keep body untouched."
      ].join("\n") + "\n"
    });

    const originalToml = ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml");

    // 1. Queue add-epic -> start-task -> complete-task marks v7 build step `built` (not `done`)
    const added = manageBmadTaskQueue(ws.root, { action: "add-epic", epicSlug: "epic-rec", splitPlanBuild: false });
    assert.equal(added.taskQueue.items.length, 1);
    const taskId = added.taskQueue.items[0].id;
    manageBmadTaskQueue(ws.root, { action: "start-task", taskId });
    manageBmadTaskQueue(ws.root, { action: "complete-task", taskId, summary: "Build complete" });
    assert.equal(loadPersistedState(ws.root).storyOverrides["epic-rec#1"].status, "built");

    // 2. Dry run leaves disk untouched
    const dry = await reconcileWorkspaceTrackersLocked(ws.root, { dryRun: true });
    assert.equal(dry.changesCount, 1);
    assert.equal(dry.changes[0].type, "v7-plan");
    assert.equal(dry.changes[0].newStatus, "built");
    assert.equal(ws.exists("_bmad-output/initiative-rec/tickets/epic-rec/tickets/plan-1-build-then-sign-off.md.bak"), false);
    assert.equal(ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml"), originalToml);

    // 3. Live reconcile updates plan-*.md with .bak and NEVER modifies tickets.toml
    const live = await reconcileWorkspaceTrackersLocked(ws.root, { dryRun: false });
    assert.equal(live.changesCount, 1);
    assert.equal(ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml"), originalToml);
    assert.equal(ws.exists("_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml.bak"), false);
    assert.equal(ws.exists("_bmad-output/initiative-rec/tickets/epic-rec/tickets/plan-1-build-then-sign-off.md.bak"), true);
    const updatedPlan = ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/plan-1-build-then-sign-off.md");
    assert.match(updatedPlan, /^status: built$/m);
    assert.match(updatedPlan, /^tracker_id: "GH-77"$/m);
    assert.match(updatedPlan, /Keep body untouched\./);

    // 4. Explicit sign-off via MCP bmad_reconcile_trackers marks done
    savePersistedState(ws.root, {
      storyOverrides: { "epic-rec#1": { status: "done", reason: "Human signed off" } }
    });
    const mcpRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "bmad_reconcile_trackers", arguments: { dryRun: false } } }]
    });
    assert.equal(mcpRes.responses[0].result.structuredContent.after.smartDoneStories, 1);
    assert.match(ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/plan-1-build-then-sign-off.md"), /^status: done$/m);
    assert.equal(ws.read("_bmad-output/initiative-rec/tickets/epic-rec/tickets/tickets.toml"), originalToml);
  });

  it("handles malformed TOML and missing backlog gracefully and keeps live repo scan p95 <= 250ms", () => {
    const ws = workspaces.create();
    seedV7Base(ws, {
      "_bmad-output/initiative-bad/initiative-bad.md": "---\ntitle: Bad\nstatus: in-progress\n---\n",
      "_bmad-output/initiative-bad/tickets/tickets.toml": "[[epic]\nbroken = [unterminated",
      "_bmad-output/initiative-bad/tickets/epic-ok/epic-ok.md": "---\ntype: epic\ntitle: Ok\n---\n",
      "_bmad-output/initiative-bad/tickets/epic-ok/tickets/tickets.toml": "[[entry]]\nid = \nbroken"
    });

    assert.doesNotThrow(() => scanBmadWorkspace(ws.root, { homeDir: ws.path("home") }));
    const badScan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.equal(badScan.epics.some((e) => e.slug === "backlog"), false);

    // Quoted frontmatter values containing " #" must not be truncated
    const fm = parseTypedFrontmatter('---\ntitle: "Fix #42 bug"\nstatus: built # inline comment\n---\n');
    assert.equal(fm.title, "Fix #42 bug");
    assert.equal(fm.status, "built");

    // Live repo scan latency check (24 runs, p95 <= 250ms)
    const durations = [];
    for (let i = 0; i < 24; i += 1) {
      const s = scanBmadWorkspace(REPO_ROOT);
      durations.push(s.v7Context.scanDurationMs);
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95) - 1] ?? durations[durations.length - 1];
    assert.ok(p95 <= 250, `expected scan p95 <= 250ms, got ${p95}ms`);
  });
});
