import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { PERSONAS } from "../scripts/debrief-engine.mjs";
import { PANEL_HTML_PATH, extractInlineScript, extractStyleContent } from "./helpers.mjs";

const BANNED_JARGON_PATTERNS = [
  { name: "STE-80", pattern: /\bste-?80\b/i },
  { name: "Rungs", pattern: /\brungs?\b/i },
  { name: "Decoder", pattern: /\bdecoder\b/i },
  { name: "Debrief", pattern: /\bdebrief\b/i },
  { name: "FlowDiff", pattern: /\bflowdiff\b/i },
  { name: "Diff-as-label", pattern: /\bdiff\b/i },
  ...PERSONAS.flatMap((persona) => {
    const cleanBadge = String(persona.badge || "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const entries = [
      {
        name: `Persona name (${persona.name})`,
        pattern: new RegExp(`\\b${persona.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
      }
    ];
    if (cleanBadge) {
      entries.push({
        name: `Persona badge (${cleanBadge})`,
        pattern: new RegExp(`\\b${cleanBadge.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
      });
    }
    return entries;
  })
];

const C1_VIOLATION_PATTERNS = [
  { name: "eval()", pattern: /\beval\s*\(/ },
  { name: "new Function", pattern: /\bnew\s+Function\b/ },
  { name: "inline on*= handler", pattern: /<[a-z][^>]*\son[a-z]+\s*=/i },
  { name: "external <script src>", pattern: /<script[^>]+src\s*=/i },
  { name: "external <link href>", pattern: /<link[^>]+href\s*=/i },
  { name: "CSS @import", pattern: /@import\b/i },
  { name: "external url(http...)", pattern: /url\(\s*['"]?https?:/i },
  { name: "fetch()", pattern: /\bfetch\s*\(/ },
  { name: "XMLHttpRequest", pattern: /\bXMLHttpRequest\b/ },
  { name: "WebSocket", pattern: /\bWebSocket\b/ },
  { name: "window.zcode", pattern: /\bwindow\.zcode\b/ }
];

const REMOVED_LEGACY_IDS = [
  "bugStoryboardSection",
  "implStoryboardSection",
  "activePersonaPill",
  "gearPersonaSelect",
  "gearSteToggleBtn",
  "tabsNav",
  "btnDistill",
  "btnXrayToggle"
];

export function extractUserFacingCopy(html) {
  const chunks = [];
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    chunks.push({ source: "<title>", text: titleMatch[1].trim() });
  }

  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : html;
  const htmlWithoutBlocks = bodyHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");

  for (const attrMatch of htmlWithoutBlocks.matchAll(
    /\b(?:aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/gi
  )) {
    if (attrMatch[1].trim()) {
      chunks.push({ source: "html-attr", text: attrMatch[1].trim() });
    }
  }

  const visibleText = htmlWithoutBlocks
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (visibleText) {
    chunks.push({ source: "visible-dom-text", text: visibleText });
  }

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  if (scriptMatch) {
    const scriptText = scriptMatch[1];
    const uiSinkPatterns = [
      /showToast\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /setButtonBusy\([^,]+,\s*true\s*,\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /\.textContent\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /\.innerHTML\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /setAttribute\(\s*['"](?:aria-label|title|placeholder)['"]\s*,\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /(?:visibleLabel|ariaLabel)\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g
    ];
    for (const re of uiSinkPatterns) {
      for (const m of scriptText.matchAll(re)) {
        if (m[2].trim()) {
          chunks.push({ source: "script-ui-sink", text: m[2].trim() });
        }
      }
    }
  }

  return chunks;
}

export function lintPanelShell(html) {
  const violations = [];

  for (const { name, pattern } of C1_VIOLATION_PATTERNS) {
    const match = html.match(pattern);
    if (match) {
      violations.push(`C1 violation (${name}): matched ${JSON.stringify(match[0])}`);
    }
  }

  const copyChunks = extractUserFacingCopy(html);
  for (const chunk of copyChunks) {
    for (const { name, pattern } of BANNED_JARGON_PATTERNS) {
      const match = chunk.text.match(pattern);
      if (match) {
        violations.push(
          `C3 jargon violation (${name}) in ${chunk.source}: matched ${JSON.stringify(match[0])}`
        );
      }
    }
  }

  for (const legacyId of REMOVED_LEGACY_IDS) {
    if (new RegExp(`id\\s*=\\s*"${legacyId}"`, "i").test(html)) {
      violations.push(`Legacy Won't-Do element still present: #${legacyId}`);
    }
  }

  return violations;
}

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
