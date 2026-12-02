import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  PANEL_HTML_PATH,
  extractInlineScript,
  extractStyleContent,
  extractUserFacingCopy,
  lintPanelShell
} from "./helpers.mjs";

export { extractUserFacingCopy, lintPanelShell };

describe("Story 13.1 — Panel shell C1 & C3 static lint", () => {
  it("passes C1 CSP/self-contained checks and C3 zero-jargon checks on assets/panel.html", () => {
    const panelHtml = readFileSync(PANEL_HTML_PATH, "utf8");
    extractStyleContent(panelHtml);
    extractInlineScript(panelHtml);

    const violations = lintPanelShell(panelHtml);
    assert.deepEqual(violations, []);
  });

  it("rejects every banned C3 user-facing term in synthetic HTML fixtures", () => {
    const bannedTerms = [
      "STE-80",
      "Rungs",
      "Decoder",
      "Debrief",
      "Diff",
      "FlowDiff",
      "Vibe Mentor",
      "Vibe-Coder Buddy",
      "Visual Mapper",
      "Indie Founder",
      "Pure ELI5"
    ];
    for (const term of bannedTerms) {
      const hostileHtml = `<!doctype html><html><head><title>VibeCompass</title></head><body><button type="button">${term}</button><script>"use strict";</script></body></html>`;
      const violations = lintPanelShell(hostileHtml);
      assert.ok(
        violations.length > 0,
        `Expected C3 lint to fail for banned term ${JSON.stringify(term)}`
      );
    }
  });

  it("rejects every C1 CSP/security violation in synthetic HTML fixtures", () => {
    const hostileSnippets = [
      `<script>eval("1+1")</script>`,
      `<script>const f = new Function("return 1");</script>`,
      `<button type="button" onclick="doStuff()">Click</button>`,
      `<script src="https://cdn.example.com/app.js"></script>`,
      `<link rel="stylesheet" href="https://cdn.example.com/app.css" />`,
      `<style>@import url("https://fonts.example.com/inter.css");</style>`,
      `<script>fetch("https://example.com");</script>`
    ];
    for (const snippet of hostileSnippets) {
      const hostileHtml = `<!doctype html><html><head><title>VibeCompass</title></head><body>${snippet}</body></html>`;
      const violations = lintPanelShell(hostileHtml);
      assert.ok(
        violations.length > 0,
        `Expected C1 lint to fail for snippet: ${snippet}`
      );
    }
  });
});
