---
title: 'Provenance & Big-5 heuristic corrections'
type: feature
ticket: 5
story: '10.5'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R5, RULE-1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/plan-10.4-index-cache-population-ad3-ad4-honest-reuse-detection.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/tickets.toml'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/debrief-engine.test.mjs'
warnings:
  - 'Baseline is HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 PLUS uncommitted Story 10.1–10.4 working-tree changes in scripts/anti-rot-engine.mjs and tests/anti-rot-engine.test.mjs. Every line number in this plan refers to that working tree. Ticket line refs are stale (sliced against commit 1581348): classifyProvenance :428-460 -> :992-1018 (ide branch :431 -> :994-997, grounding :442-447 -> :999-1006, humanMarkers :451 -> :1009); detectBigFiveAiGuesses :476-531 -> :1036-1087 (timeoutRe -> :1041, fallbackRe -> :1051, importRe :497 -> :1057, secRe :515 -> :1079); detectShadowDependencyBloat :533 -> :1097-1101; tests 720 -> :1013, 734 -> :1026, 779 -> :1070, 790 -> :1080, auth-header todo -> :1092, classifyEdit sibling todo 306 -> :445.'
  - 'Investigation finding (verified 2026-12-01 against the working tree): commit 42dda18 landed PARTIAL fixes for several Story 10.5 findings (length >= 4 prompt filter, `#` in humanMarkers, BUILTIN_MODULES + node: exclusion and scoped import parsing, removal of bare `authorization` from secRe). As a result, all 5 Story 10.5 TODO tests (:1013, :1026, :1070, :1080, :1092) currently PASS (`node --test tests/anti-rot-engine.test.mjs`: 101/101 pass, 0 fail, 0 node:test todo), yet still carry `"TODO: "` prefixes, stale pre-fix comments, and incomplete fixture coverage (e.g. `:1070` does not test `import { randomUUID } from ''node:crypto''`, `:1080` does not test `@scope/pkg`).'
  - 'Reproduced LIVE defects (all 10 verified via `node --input-type=module` repro against the current working tree on 2026-12-01): (1) `classifyProvenance` grounding still uses substring `.includes()` (`["port","form","data"]` against `import { transformMetadata } from "./x.js";` -> `"human-decided"`); (2) grounding denominator ignores added-line count (3 hits on line 1 of a 20-line hunk -> `"human-decided"`); (3) `humanMarkers` omits `--` comments (`-- intentionally denormalized` -> `"ai-proposed"`); (4) `timeoutRe` misses `setTimeout(() => retryFetch(), 5000)` (`[]`) while falsely flagging `// timeout: 5000`, `timeout === 4500`, and `retry(3)`; (5) `importRe` falsely flags SQL strings (`const q = ''SELECT * from "users"'';` -> `{ type: "new-dependency", value: "users" }`) and commented imports; (6) `fallbackRe` misses silent fallback after a nested block (`} catch (err) { if (debug) { log(err); } return []; }` -> `[]`); (7) `fallbackRe` falsely flags rethrowing catch containing `{ default: true }` (`} catch (err) { log({ default: true }); throw err; }` -> `silent-fallback`); (8) `fallbackRe` bleeds across unclosed catch braces into adjacent functions (`} catch (err) {\n  throw err;\nfunction next() {\n  return 42;\n}` -> `silent-fallback`); (9) `secRe` deleted `authorization` completely so genuine auth relaxations (`authorization: false`, `skipAuth: true`, `rejectUnauthorized: false`) return `[]`; (10) `detectShadowDependencyBloat` still carries the vague scaffold comment `"For the architecture scaffold, return empty."` instead of an explicit v1.1 deferred-stub contract.'
  - 'BOUNDARY ON `source === "ide"` (`scripts/anti-rot-engine.mjs:994-997`): Do NOT delete the `source === "ide"` check. Committed passing test `tests/anti-rot-engine.test.mjs:989` ("trusts an IDE ledger entry as ground truth") explicitly pins `classifyProvenance(..., [{ relPath: "src/a.js", source: "ide" }]) === "human-decided"`, `updateFogLedger` (:1251) and `classifyEdit` (:1613) share the `"ide"` contract, and Epic 11 Story 3 (`epic-attribution-ledger/tickets/tickets.toml:33`) mandates `source in {ai, human, ide}`. Instead: align with `updateFogLedger` by accepting `source === "ide" || source === "human"` using the latest matching ledger entry, and record an explicit JSDoc + inline note documenting why `scripts/hook-runner.mjs:244-249` only emits `source: "ai"` in v1 (out-of-band human edits are inferred by absence via `classifyEdit`; automatic IDE-hook capture is deferred to v1.1).'
  - 'EXISTING TEST CONSTRAINT ON GROUNDING THRESHOLD (`tests/anti-rot-engine.test.mjs:1005`): `classifyProvenance("src/a.js", [{ added: "const delay = 800;\napp.use(cors());" }], ["delay", "800", "cors"], [])` asserts `"ai-proposed"` (NOT `"human-decided"`). It has 2 tokens of length >= 4 (`delay`, `cors`) covering 2/2 lines. Keep the minimum grounded informative-token count at `>= 3` so this pinned test remains green.'
  - 'ZERO-DEPENDENCY GUARD (`tests/debrief-engine.test.mjs:2824-2830`): `GUARD_FROM_RE` and `GUARD_SIDE_EFFECT_RE` are line-anchored (`^[ \t]*`) against real static import/export statements. Every new fixture string in `tests/anti-rot-engine.test.mjs` that embeds third-party imports (`zod`, `@scope/pkg`, `@acme/thing`, `express`, etc.) MUST keep non-whitespace JS tokens before `import` on the same line (e.g., `{ added: "import { x } from ''@scope/pkg'';" }`) — never start a multi-line template literal line with `import ... from ''pkg''`.'
deferred:
  - 'Automatic IDE-edit hook capture (`source: "ide"` emitted by host hooks): v1 ZCode hooks (`hooks/hooks.json`, `scripts/hook-runner.mjs:244-249`) only fire on AI Edit/Write tools and therefore only record `source: "ai"`. Out-of-band human edits are inferred by absence in `classifyEdit`; explicit `"ide"`/`"human"` entries remain supported for programmatic callers and Epic 11 Story 3, with native IDE-save hook capture deferred to v1.1.'
  - '`detectShadowDependencyBloat` Tier-1 `package.json` diffing & bare-specifier tracking: deferred to Wave 2 / v1.1 (PRD Deferred scope), matching Story 10.4''s deferral of `node_modules:` bare-specifier graph edges (`scripts/anti-rot-engine.mjs:540-543`). Diff-level unprompted third-party imports are already covered by `detectBigFiveAiGuesses` (`"new-dependency"`). Recorded explicitly in the function JSDoc and inline comment so it is never a silent `[]`.'
  - 'Epic 11 Story 3: `classifyEdit` newest-entry/timestamp validation & ledger shape hardening, plus converting TODO test `tests/anti-rot-engine.test.mjs:445` (must stay untouched in Story 10.5).'
  - 'Epic 12: MCP tool validation and atlas/guardrail stdio hardening, plus converting TODO tests `tests/anti-rot-engine.test.mjs:1396`, `:1617`, `:1637` (must stay untouched in Story 10.5).'
---

<intent-contract>

## Intent

**Problem:** Story 10.5 finishes Epic 10 (R5, RULE-1) by making the shipped provenance classifier and Big-5 AI-guess heuristics in `scripts/anti-rot-engine.mjs:980-1102` honest against real-world diffs, eliminating both false positives (AI-written code mislabeled `human-decided`, comments/SQL/bare auth reads/rethrowing catches flagged as AI guesses) and false negatives (`--` human markers missed, `setTimeout(fn, 5000)` missed, silent fallbacks after nested blocks missed, genuine authorization relaxations missed after commit `42dda18` deleted `authorization` from `secRe`). Although commit `42dda18` already landed partial fixes that let the five Story 10.5 `TODO:` tests pass their narrow assertions, ten concrete defects were reproduced live against the working tree on 2026-12-01, the five tests still carry `"TODO: "` prefixes and stale comments, and `detectShadowDependencyBloat` still has a vague scaffold comment instead of an explicit deferred-stub contract.

**Approach:**

1. **Internal linear code sanitizer `sanitizeCodeForScan(source, { maskStrings = false })` and `escapeRegExp(str)`** placed just above the Tier 1 Provenance / Big-5 sections in `scripts/anti-rot-engine.mjs` (~:980):
   - Single O(N) quote-aware pass handling `'`, `"`, `` ` `` (with `\` escapes), `//...\n`, `/*...*/`, and line-/whitespace-leading `#...\n` (avoiding `#fff` and `this.#field`). Preserves newlines; replaces stripped comments (and, when `maskStrings: true`, string interior characters while keeping outer quotes) with spaces.
   - Used ONLY by `detectBigFiveAiGuesses` — NEVER by `classifyProvenance`'s `humanMarkers`, which intentionally inspects comments.
2. **Fix `classifyProvenance(filePath, diffHunks, promptTokens, attributionLedger)` (`:992-1018`):**
   - **Step 1 (Attribution ledger + documented `ide` boundary):** Resolve the **latest** matching ledger entry for `filePath` (normalizing `\` and leading `./` on both sides; highest finite `timestampMs ?? recordedAt`, tie-broken by later array index). Return `"human-decided"` when `ledgerEntry.source === "ide" || ledgerEntry.source === "human"` (aligning with `updateFogLedger` at `:1251` and Epic 11 Story 3's `{ai, human, ide}` contract while preserving committed test `:989`). Document explicitly in JSDoc + inline comment that `scripts/hook-runner.mjs` only writes `source: "ai"` in v1 (no IDE-save hook in ZCode; out-of-band human edits are inferred by absence via `classifyEdit`; automatic IDE-hook capture is deferred to v1.1).
   - **Step 2 (Whole-word informative grounding with added-line denominator):**
     - Split added hunk text into substantive lines (`addedLines`: trimmed non-empty lines matching `/[a-z0-9]/i` so standalone `}` closing-brace lines do not distort small blocks).
     - Extract unique lowercased prompt tokens of length `>= 4`, excluding a fixed `GROUNDING_STOPWORDS` set of non-informative English/JS boilerplate words (`this`, `that`, `with`, `from`, `into`, `have`, `will`, `when`, `then`, `else`, `true`, `false`, `null`, `undefined`, `const`, `return`, `import`, `export`, `function`, `class`, `async`, `await`, `void`, `file`, `code`, `make`, `just`, `only`, `also`, `some`, `more`, `very`, `like`, `what`, `each`, `them`, `they`, `your`, `here`, `there`).
     - Match each informative token as a **whole word** against `addedLines` via `new RegExp("(?<![a-z0-9_])" + escapeRegExp(tok) + "(?![a-z0-9_])", "i")`.
     - Require `addedLines.length > 0 && meaningful.length >= 3 && groundedTokens >= 3 && (groundedTokens / meaningful.length) >= 0.6 && (groundedLines / addedLines.length) >= 0.5` to classify `"human-decided"`. (Keeping `>= 3` preserves existing test `:1005`.)
   - **Step 3 (Comment markers across `//`, `#`, and `--`):** Extend `humanMarkers` at `:1009` to `/(?:\/\/|#|--)\s*(?:intentionally|MUST\s+keep|workaround\s+for|by\s+design|required\s+because)/i`.
   - **Step 4:** Unchanged (`detectBigFiveAiGuesses` -> `"ai-guessed-assumption"`, else `"ai-proposed"`).
3. **Fix `detectBigFiveAiGuesses(diffHunks, promptTokens = [])` (`:1036-1087`):**
   - Normalize `promptTokens` defensively (`Array.isArray(promptTokens) ? promptTokens.map(String) : []` + lowercased `Set`).
   - **1. Invented timeouts/retries/limits** (on `codeNoCommentsOrStrings`):
     - Call forms: `/\b(?:setTimeout|setInterval)\s*\([^,\n]+,\s*(\d+)\b/g` and `/\bAbortSignal\.timeout\s*\(\s*(\d+)\s*\)/g`.
     - Plausible identifier assignment/property forms (only `=` excluding `==`/`===`, or `:` — never `(`): `/\b(?:[a-zA-Z_$][\w$]*?(?:Timeout|Retry|Retries|Delay|Interval)(?:Ms|Sec|Seconds|Count|Limit)?|(?:timeout|retry|retries|maxRetries|delay|interval)(?:Ms|Sec|Seconds|Count|Limit)?)\s*(?:=(?!=)|:)\s*(\d+)\b/g`.
     - Suppress when `promptList.includes(value)`.
   - **2. Silent catch-and-fallback defaults** (on `codeNoCommentsOrStrings` via bounded brace-balanced helper `extractBoundedCatchBodies(code, maxSpan = 400)`):
     - Locate each `/\bcatch\s*(?:\([^)]*\))?\s*\{/g`, walk forward tracking `{`/`}` depth up to `maxSpan = 400` chars.
     - If unclosed within `maxSpan`/EOF, truncate before any `\b(?:function|class)\b` boundary so a partial diff hunk never bleeds into a following function.
     - Strip nested `function ...(...) { ... }` and `=> { ... }` callback bodies inside the catch block so a `return` inside an error-formatting callback does not falsely look like a catch-level fallback.
     - Flag `"silent-fallback"` when the remaining catch-level body matches `/\breturn\b|\bresolve\s*\(|\bdefault\b(?!\s*:)/` (excludes object property keys `{ default: true }` and `switch` `default:` labels).
   - **3. New third-party dependencies** (on `codeNoComments`):
     - Replace bare `\bfrom\s+` with statement-scoped import/export/require patterns so SQL strings (`SELECT * from "users"`) never false-positive:
       - Static import/export `from`: `/(?:\b(?:import|export)\b[^;\n]*?|\}[ \t]*)\bfrom\s*['"]([^'"]+)['"]/g`
       - Side-effect import: `/(?:^|[;\n])[ \t]*import\s+['"]([^'"]+)['"]/g`
       - `require(...)` and dynamic `import(...)`: `/\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g`
     - Exclude relative (`.`), absolute (`/`), `node:`-prefixed specifiers, and `BUILTIN_MODULES` (covering bare `crypto`, `fs`, `fs/promises`, `os`, etc.).
     - Extract short (`zod`) and scoped (`@scope/pkg`, `@scope/pkg/subpath` -> `@scope/pkg`) package names with valid non-empty segments; suppress if `pkg` or `spec` is in `promptList`.
   - **4. Schema/storage key names** (on `codeNoCommentsOrStrings`): preserve existing `keyRe`, now immune to comment/string false positives.
   - **5. Security/auth/CORS relaxations** (on `codeNoComments`):
     - Keep `cors|credentials:\s*['"]include['"]|access-control|csrf|x-frame`.
     - Add context-gated authorization/TLS relaxation branches:
       - `authorization\s*[:=]\s*(?:false|null|['"]?(?:none|off|disabled|skip|bypass)['"]?)`
       - `(?:skip|disable|bypass|ignore|no)[_-]?auth(?:orization)?\s*[:=]\s*true\b`
       - `(?:require|enforce|check|verify)[_-]?auth(?:orization)?\s*[:=]\s*false\b`
       - `rejectUnauthorized\s*[:=]\s*false\b`
       - `allowUnauthorized\s*[:=]\s*true\b`
     - Bare `req.headers.authorization` reads never match. Suppress when `promptLower` contains the exact lowercased match or (for auth-relaxation matches) `"authorization"`, `"auth"`, or `"rejectunauthorized"`.
4. **Explicitly document `detectShadowDependencyBloat(workspaceRoot, promptTokens = [])` (`:1097-1101`) as a v1.1 deferred stub:**
   - Replace the vague scaffold comment with an explicit `Deferred (Wave 2 / v1.1 — PRD Deferred scope)` JSDoc + inline rationale pointing to Story 10.4's `node_modules:` omission (`:540-543`) and `detectBigFiveAiGuesses`'s diff-level `"new-dependency"` check. Keep `return []` and keep test `:1104` green.
5. **Convert the five Story 10.5 `TODO:` tests (`:1013`, `:1026`, `:1070`, `:1080`, `:1092`) and add coverage for all 10 reproduced defects and all verify-gate fixtures** in `tests/anti-rot-engine.test.mjs`, keeping the four other-story `TODO:` tests (`:445`, `:1396`, `:1617`, `:1637`) strictly untouched.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; no `package.json`), and `scripts/anti-rot-engine.mjs` stays pure with respect to stdio (zero `stdout`/`stderr` writes, no `console.log`).
- Keep every exported function name, parameter order, and return shape unchanged (`classifyProvenance`, `detectBigFiveAiGuesses`, `detectShadowDependencyBloat`).
- Keep every function throw-free on `null`/`undefined`/non-array/empty `diffHunks`, `promptTokens`, or `attributionLedger`, and safe against regex metacharacters in `promptTokens`.
- Keep all Big-5 scanning linear/bounded (no catastrophic backtracking; catch-block walk bounded by `maxSpan = 400`).
- Keep all existing passing tests green (including `:989` IDE ledger test, `:1005` 2-token prompt test, `:1104` shadow-dependency stub test, and the zero-dependency guard at `tests/debrief-engine.test.mjs:2824-2830`).
- Place every third-party import fixture string in `tests/anti-rot-engine.test.mjs` after non-whitespace JS code on the same line so `GUARD_FROM_RE` / `GUARD_SIDE_EFFECT_RE` do not mistake it for a real test import.

**Never:**
- Never remove the `source === "ide"` ledger check (it is pinned by `:989` and Epic 11 Story 3); document its v1 production boundary honestly instead.
- Never touch `scripts/hook-runner.mjs`, `scripts/mcp-server.mjs`, `scripts/live-repo-engine.mjs`, `scripts/debrief-engine.mjs`, `assets/panel.html`, or `tests/vibecompass-transports.test.mjs`.
- Never convert or modify the four other-story `TODO:` tests (`tests/anti-rot-engine.test.mjs:445` -> Epic 11 Story 3; `:1396`, `:1617`, `:1637` -> Epic 12).
- Never implement user-facing Wave-2 UI features or `package.json` lockfile parsing inside `detectShadowDependencyBloat` (PRD Deferred scope -> v1.1).
- Never weaken or delete any existing test assertion.
- Never mark ticket `10.5` done in `tickets.toml` during planning; planning halts at `ready-for-dev`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Short prompt tokens (converted todo `:1013`) | `added: "const abc = 1;\nconst def = 2;\n"`, `promptTokens: ["c","o","n","s","t","a","b","d","e","f","=","1"]` | `"ai-proposed"` | Never throws |
| Substring collision (reproduced defect #1) | `added: 'import { transformMetadata } from "./x.js";'`, `promptTokens: ["port","form","data"]` | `"ai-proposed"` (whole-word match finds 0 hits) | Never throws |
| Unrelated prompt tokens (verify fixture) | `added: "function computeTax(amount) { return amount * 0.2; }"`, `promptTokens: ["deploy","docker","cluster","ingress"]` | `"ai-proposed"` | Never throws |
| Large AI hunk diluted by ungrounded lines (reproduced defect #2) | 1 grounded line + 19 ungrounded lines, `promptTokens: ["alpha","beta","gamma"]` | `"ai-proposed"` (`lineRatio = 1/20 < 0.5`) | Never throws |
| Boilerplate/stopword-only prompt | `added: "import { x } from './a.js';\nexport const fn = () => { return x; };"`, `promptTokens: ["import","from","export","const","return"]` | `"ai-proposed"` (stopwords excluded) | Never throws |
| Genuine prompt-grounded hunk (positive control) | `added: "function calculateDiscount(invoice) {\n  return invoice.subtotal * discountRate;\n}"`, `promptTokens: ["calculateDiscount","invoice","subtotal"]` | `"human-decided"` (`3/3` tokens, `2/2` substantive lines) | Never throws |
| Regex metacharacters in `promptTokens` | `promptTokens: ["foo.bar","a+b","(test)","[0]"]` | Safely escaped; never throws `SyntaxError` | Never throws |
| Comment markers `//`, `#`, `--` (converted todo `:1026`, defect #3) | `"// intentionally ..."`, `"# intentionally keep this fallback"`, `"-- intentionally denormalized"` | All three return `"human-decided"` | Never throws |
| Ledger entry latest-match & `ide`/`human` alignment | `[{ relPath: "src/a.js", source: "ide", timestampMs: 1 }, { relPath: "src/a.js", source: "ai", timestampMs: 2 }]`; single `{ relPath: "src/a.js", source: "ide" }`; single `{ relPath: "src/a.js", source: "human" }` | Latest `"ai"` -> `"ai-proposed"`; `"ide"` -> `"human-decided"`; `"human"` -> `"human-decided"` | Never throws |
| Node built-ins (verify fixture, converted todo `:1070`) | `import { randomUUID } from 'node:crypto';`, `const fs = require('crypto');`, `import { readFile } from 'fs/promises';` | Zero `"new-dependency"` guesses | Never throws |
| Short & scoped packages (verify fixture, converted todo `:1080`) | `import { z } from 'zod';`, `import { x } from '@scope/pkg';`, `import { y } from '@scope/pkg/sub';`, `import { thing } from '@acme/thing';` | `"new-dependency"` values `"zod"`, `"@scope/pkg"`, `"@scope/pkg"`, `"@acme/thing"` | Never throws |
| Non-import `from` string & commented import (defect #5) | `const q = 'SELECT * from "users"';`, `// import fake from 'chalk';` | Zero `"new-dependency"` guesses | Never throws |
| Bare auth header read vs auth relaxation (verify fixture, converted todo `:1092`, defect #9) | Reads: `req.headers.authorization`, `if (req.headers.authorization) {}`, `headers.get('Authorization')`; Relaxations: `authorization: false`, `authorization = 'none'`, `skipAuthorization = true`, `requireAuth: false`, `rejectUnauthorized: false` | Reads -> `[]`; each relaxation -> `"security-relaxation"` (suppressed when `"authorization"`/`"auth"`/`"rejectUnauthorized"` is prompted) | Never throws |
| Scoped timeout regex (defect #4) | Flagged: `const timeout = 4500;`, `setTimeout(() => fn(), 5000);`, `AbortSignal.timeout(3000)`, `requestTimeoutMs = 2500`; Not flagged: `// timeout: 5000`, `const s = "timeout: 5000";`, `if (timeout === 4500)`, `retry(3)` | Exact match on flagged forms; zero guesses on non-timeout/comment/string/comparison forms | Never throws |
| Bounded silent-fallback across nested blocks (defects #6–#8) | Flagged: `} catch (err) { return []; }`, `} catch (err) { if (debug) { log(err); } return []; }`, `} catch { resolve(null); }`; Not flagged: `} catch (err) { log({ default: true }); throw err; }`, unclosed catch followed by `function next() { return 42; }`, `} catch (err) { items.map((x) => { return x.id; }); throw err; }` | Catches nested-block fallbacks; zero false positives on `{ default: true }`, unclosed catches, or inner callback returns; O(1)-bounded scan | Never throws |
| Deferred shadow-dependency stub (defect #10) | `detectShadowDependencyBloat(root, ["react"])` | Returns `[]` with explicit v1.1 deferred-stub JSDoc & inline note (never silent) | Never throws |
| Null/malformed inputs | `classifyProvenance("a.js", null, null, null)`, `detectBigFiveAiGuesses(null, null)` | `"ai-proposed"`, `[]` | Never throws |

</intent-contract>

## Code Map

Baseline observed 2026-12-01 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Story 10.1–10.4 edits):
- `node --test tests/anti-rot-engine.test.mjs` -> exit `0`: `101` tests across `14` suites (`101` pass, `0` fail, `0` skipped, `0` node:test todo; `9` tests carry `"TODO: "` prefixes: `:445` Epic 11.3, `:1013`/`:1026`/`:1070`/`:1080`/`:1092` Story 10.5, `:1396`/`:1617`/`:1637` Epic 12).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`: `567` tests across `84` suites (`565` pass, `0` fail, `2` skipped, `0` todo), all 4 version locations synced to `0.4.0`.
- `grep -n "TODO:" tests/anti-rot-engine.test.mjs` -> 9 hits (`:445`, `:1013`, `:1026`, `:1070`, `:1080`, `:1092`, `:1396`, `:1617`, `:1637`).
- Live repro run on 2026-12-01 confirmed all 10 defects listed in `warnings:` above.

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - NEW internal helpers above Tier 1 Provenance (~:980): `escapeRegExp(str)`, `GROUNDING_STOPWORDS` (`Set`), `sanitizeCodeForScan(source, { maskStrings })`, `extractBoundedCatchBodies(code, maxSpan = 400)`, `stripNestedFunctionBodies(body)`.
  - `:992-1018` `classifyProvenance`:
    - Latest-entry ledger lookup accepting `source === "ide" || source === "human"`, plus explicit JSDoc + inline note on the v1 `hook-runner.mjs` `"ai"`-only boundary and v1.1 IDE-hook deferral.
    - Whole-word informative-token grounding (`length >= 4`, excluding `GROUNDING_STOPWORDS`) with substantive added-line count denominator (`groundedTokens >= 3 && tokenRatio >= 0.6 && lineRatio >= 0.5`).
    - Extend `humanMarkers` (`:1009`) to cover `//`, `#`, and `--`.
  - `:1034-1087` `detectBigFiveAiGuesses`:
    - Defensive `promptTokens` normalization; comment/string sanitization via `sanitizeCodeForScan`.
    - Scoped Pattern 1 (`timeoutCallRe`, `abortTimeoutRe`, `timeoutAssignRe` with `=(?!=)` / `:`).
    - Bounded brace-balanced Pattern 2 (`extractBoundedCatchBodies` + `stripNestedFunctionBodies`, excluding `default:`).
    - Statement-scoped Pattern 3 (static `import`/`export ... from`, side-effect `import`, `require(...)` / dynamic `import(...)`, `node:` + `BUILTIN_MODULES` exclusion, short & scoped package extraction).
    - Sanitized Pattern 4 (`keyRe` on `codeNoCommentsOrStrings`).
    - Context-gated Pattern 5 (keep CORS/CSRF/X-Frame; add explicit authorization/TLS relaxation forms; bare `req.headers.authorization` reads never match).
  - `:1093-1101` `detectShadowDependencyBloat`:
    - Upgrade JSDoc + inline comment to an explicit `Deferred (Wave 2 / v1.1 — PRD Deferred scope)` stub note referencing Story 10.4 (`:540-543`) and `detectBigFiveAiGuesses` (`"new-dependency"`).
- `tests/anti-rot-engine.test.mjs`:
  - `:988-1035` (`describe("anti-rot-engine provenance classification")`):
    - Convert `:1013` (`TODO: does not call ungrounded code Human-Decided on short prompt tokens`) and `:1026` (`TODO: recognizes human markers in hash-comment languages`): drop `"TODO: "` prefixes, update comments to pin the fixed behavior, add `--` comment marker assertion.
    - Add tests for whole-word substring non-collision (`port`/`form`/`data` vs `transformMetadata`), unrelated prompt tokens, added-line denominator dilution (20-line hunk), stopword-only prompts, regex-metacharacter safety, positive-control grounded hunk, and latest-match / `"human"` ledger entry behavior.
  - `:1037-1112` (`describe("anti-rot-engine Big-5 AI-guess detection")`):
    - Convert `:1070` (`TODO: never calls a Node built-in a new dependency`), `:1080` (`TODO: catches short and scoped package names`), and `:1092` (`TODO: does not flag a plain read of an authorization header`): drop `"TODO: "` prefixes, update comments, and include exact verify fixtures (`import { randomUUID } from 'node:crypto';`, `'fs/promises'`, `'zod'`, `'@scope/pkg'`, `'@scope/pkg/subpath'`, bare auth header reads + positive-control auth relaxations + prompt suppression).
    - Add tests for scoped timeouts (`setTimeout(fn, 5000)`, `AbortSignal.timeout(3000)`, `requestTimeoutMs = 2500` vs comment/string/comparison/`retry(3)` non-matches), bounded silent-fallback across nested blocks (nested `if` + `return` caught; `{ default: true }` + `throw`, unclosed catch + next function, and inner arrow `return` + `throw` not caught), and non-import `from` string / commented-import non-matches.
    - Keep `:1104` (`documents the shadow-dependency scan as an empty stub`) green.
    - Keep all third-party import fixture strings off column-0/line-start so `tests/debrief-engine.test.mjs:2824-2830` stays green.

Read-only references (do not modify):
- `scripts/hook-runner.mjs:238-252` (PostToolUse attribution writer — only emits `source: "ai"` in v1).
- `scripts/anti-rot-engine.mjs:535-547` (Story 10.4 deferral JSDoc convention), `:1251` (`updateFogLedger` accepts `"human" || "ide"`), `:1600-1616` (`classifyEdit` — Epic 11 Story 3's domain).
- `tests/debrief-engine.test.mjs:2817-2856` (zero-dependency test-import guard regex).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/anti-rot-engine.mjs` — add internal helpers `escapeRegExp`, `GROUNDING_STOPWORDS`, `sanitizeCodeForScan`, `extractBoundedCatchBodies`, and `stripNestedFunctionBodies` above the Tier 1 Provenance section (~:980).
- [x] `scripts/anti-rot-engine.mjs` — update `classifyProvenance` (:992-1018): latest-match ledger lookup supporting `"ide" | "human"` with explicit v1 boundary / v1.1 deferral note; whole-word informative-token grounding with substantive added-line denominator; extend `humanMarkers` to `//`, `#`, and `--`.
- [x] `scripts/anti-rot-engine.mjs` — update `detectBigFiveAiGuesses` (:1036-1087): comment/string sanitization, scoped timeout patterns, bounded brace-balanced silent-fallback scanner, statement-scoped dependency patterns preserving `node:`/`BUILTIN_MODULES` exclusion and short/scoped package matching, and context-gated authorization/TLS relaxation patterns.
- [x] `scripts/anti-rot-engine.mjs` — update `detectShadowDependencyBloat` (:1093-1101) with an explicit `Deferred (Wave 2 / v1.1 — PRD Deferred scope)` JSDoc and inline note (never a silent `[]`).
- [x] `tests/anti-rot-engine.test.mjs` — convert the five Story 10.5 `TODO:` tests (:1013, :1026, :1070, :1080, :1092) and add tests covering every verify-gate fixture and every row of the I/O matrix without touching the four other-story `TODO:` tests (:445, :1396, :1617, :1637).
- [x] Run the Verification commands and confirm zero regressions across `tests/anti-rot-engine.test.mjs`, the full test suite (including the zero-dependency guard), and `scripts/check-version-sync.mjs`.

**Acceptance Criteria:**
- Given `import { randomUUID } from 'node:crypto';`, `const fs = require('crypto');`, and `import { readFile } from 'fs/promises';`, when `detectBigFiveAiGuesses` runs, then zero `"new-dependency"` guesses are returned (verify-gate fixture 1).
- Given `import { z } from 'zod';`, `import { x } from '@scope/pkg';`, and `import { thing } from '@acme/thing';`, when `detectBigFiveAiGuesses` runs, then `"new-dependency"` catches with values `"zod"`, `"@scope/pkg"`, and `"@acme/thing"` are returned, while SQL `'SELECT * from "users"'` and commented imports produce zero `"new-dependency"` catches (verify-gate fixture 2).
- Given bare authorization header reads (`const header = req.headers.authorization;`, `if (req.headers.authorization) {}`, `headers.get("Authorization")`), when `detectBigFiveAiGuesses` runs, then zero `"security-relaxation"` guesses are returned; given relaxation contexts (`authorization: false`, `authorization = "none"`, `skipAuthorization = true`, `requireAuth: false`, `rejectUnauthorized: false`), `"security-relaxation"` guesses ARE returned unless prompted (verify-gate fixture 3).
- Given an AI-written hunk with unrelated prompt tokens, short prompt tokens (`< 4` chars), substring-only overlaps (`port`/`form`/`data` inside `import { transformMetadata }`), stopword-only prompts, or 3 grounded tokens diluted across 20 added lines, when `classifyProvenance` runs, then it never returns `"human-decided"`; given a hunk with `>= 3` whole-word informative prompt tokens covering `>= 60%` of informative tokens and `>= 50%` of substantive added lines, it returns `"human-decided"` (verify-gate fixture 4).
- Given `# intentionally keep this fallback`, `// intentionally keep this branch`, or `-- intentionally denormalized`, when `classifyProvenance` runs, then each returns `"human-decided"` (verify-gate fixture 5).
- Given `setTimeout(() => fn(), 5000);`, `AbortSignal.timeout(3000)`, or `const requestTimeoutMs = 2500;`, `detectBigFiveAiGuesses` flags `"invented-timeout"`; given `// timeout: 5000`, `const s = "timeout: 5000";`, `if (timeout === 4500)`, or `retry(3)`, it returns zero `"invented-timeout"` guesses.
- Given `} catch (err) { if (debug) { log(err); } return []; }`, `detectBigFiveAiGuesses` flags `"silent-fallback"`; given `} catch (err) { log({ default: true }); throw err; }`, an unclosed catch followed by `function next() { return 42; }`, or `} catch (err) { items.map((x) => { return x.id; }); throw err; }`, it returns zero `"silent-fallback"` guesses.
- Given `scripts/anti-rot-engine.mjs`, `classifyProvenance` documents the v1 `source === "ide"` boundary honestly while preserving `"ide"`/`"human"` support, and `detectShadowDependencyBloat` carries an explicit Wave 2 / v1.1 deferred-stub note.
- Given `tests/anti-rot-engine.test.mjs`, `grep -c 'it("TODO: ' tests/anti-rot-engine.test.mjs` is `4` (only `:445`, `:1396`, `:1617`, `:1637` remain untouched), and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` exits `0` with zero failures.

## Design Notes

- **Why keep `source === "ide"` (plus `"human"`) with a recorded note instead of deleting it:** Deleting the branch would break the committed passing test `tests/anti-rot-engine.test.mjs:989`, diverge from `updateFogLedger` (`:1251`) and `classifyEdit` (`:1613`), and conflict with Epic 11 Story 3 (`source in {ai, human, ide}`). Keeping the branch with latest-entry resolution and an explicit JSDoc/inline note explaining why `hook-runner.mjs` only writes `"ai"` in v1 satisfies R5's honesty rule while preserving downstream contracts.
- **Why substantive added-line coverage (`>= 0.5`) pairs with token coverage (`>= 0.6`, `>= 3` tokens):** Measuring only `grounded / meaningful.length` lets a 3-token prompt ground an entire 20-line AI hunk on line 1; measuring only `grounded / totalChars` (the original `:442-447` formula) broke on short tokens. Requiring both whole-word token coverage (`>= 3` informative tokens, `>= 60%`) and substantive-line coverage (`>= 50%` of lines matching `/[a-z0-9]/i`) resists both short-token inflation and large-hunk dilution while keeping existing 2-token test `:1005` (`"ai-proposed"`) green.
- **Why a tiny O(N) quote-aware sanitizer + brace counter instead of complex nested regexes:** Nested regexes for catch blocks risk exponential backtracking on malformed diffs and still break on `}` inside string literals or unclosed partial hunks. A 35-line linear sanitizer (`sanitizeCodeForScan`) plus a 400-char-bounded brace counter (`extractBoundedCatchBodies`) gives deterministic linear-time bounds, eliminates comment/string false positives across Big-5 checks, and fixes Review Triage Log #9 (`importRe` matching comments) at zero dependency cost.
- **Why `detectShadowDependencyBloat` stays a documented v1.1 deferred stub:** Story 10.4 explicitly omitted `node_modules:` bare-specifier edges from the v1 cached `importGraph` (`scripts/anti-rot-engine.mjs:540-543`), zero production callers invoke `detectShadowDependencyBloat`, existing test `:1104` pins it as an empty stub, and Epic 10 forbids new Wave-2 features beyond correcting what already ships. Recording the explicit Wave 2 / v1.1 deferred-stub contract (and pointing diff-level callers to `detectBigFiveAiGuesses` `"new-dependency"`) eliminates the silent scaffold `[]` cleanly.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs` -> exit `0`, 0 fail, 0 node:test todo; confirm all five verify-gate fixtures pass by explicit test assertions: `import { randomUUID } from 'node:crypto'` is not a `new-dependency` guess; `zod` and `@scope/pkg` imports are detected; an authorization header read alone yields no `security-relaxation` guess (while auth relaxations do); an AI-written hunk with unrelated/short/substring/diluted prompt tokens never classifies as `human-decided`; a `# intentionally` (and `-- intentionally`) marker is recognized.
- `node --check scripts/anti-rot-engine.mjs` -> exit `0`.
- `grep -c 'it("TODO: ' tests/anti-rot-engine.test.mjs` -> `4` (down from `9`; the five Story 10.5 todos converted, the four other-story todos at `:445`, `:1396`, `:1617`, `:1637` untouched).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`, 0 fail (zero-dependency guard at `tests/debrief-engine.test.mjs:2824-2856` stays green with the new fixture strings), all 4 version locations synced to `0.4.0`.
