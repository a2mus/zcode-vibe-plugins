---
title: 'Ledger integrity: validated entries, latest-match classifyEdit, 500 cap'
type: fix
ticket: 3
story: '11.3'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
covers: [R3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.1-guaranteed-frame-guarded-stdin-top-level-catch.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.2-drive-aware-workspace-containment-in-post-tool.md'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/helpers.mjs'
warnings:
  - 'STALE SLICE NUMBERS: tickets.toml:33 and epic-attribution-ledger.md:30 cite `recordAttribution (scripts/anti-rot-engine.mjs:835-848)` and `classifyEdit (:853-866)` with the claim "find currently returns the oldest". Those are pre-Epic-10 slice numbers (epic-attribution-ledger.md:62: "Line numbers shift as the suites are extended — stories cite test names as the stable reference"). In the working tree, recordAttribution is at scripts/anti-rot-engine.mjs:1839-1852, classifyEdit at :1857-1873, saveIndexCache at :353-371, loadIndexCache at :328-346. classifyEdit ALREADY implements timestamp-limit + latest-match (verified empirically this session: ledger [ai@t1, ide@t2] for (m.js, same sha) → classifyEdit(t=2)="human", classifyEdit(t=1)="ai", classifyEdit()="human"); the identical logic exists even at HEAD `0b34f64` (git show HEAD:./scripts/anti-rot-engine.mjs :1018-1033). The "oldest match" finding was true of `classifyProvenance` (HEAD used `.find()`) and was already fixed in the working tree by uncommitted Epic 10 edits (scripts/anti-rot-engine.mjs:1145-1176 now iterates latest-stamp). Conclusion: Story 11.3 needs NO classifyEdit engine change and NO hook-runner change — the remaining work is recordAttribution validation + refresh, the keyed save-time merge, and the test conversions.'
  - 'Working tree = HEAD 0b34f64 + uncommitted Epic 10 edits (scripts/anti-rot-engine.mjs, tests/anti-rot-engine.test.mjs, scripts/live-repo-engine.mjs, tests/live-repo-engine.test.mjs) + uncommitted Story 11.1/11.2 edits (scripts/hook-runner.mjs, tests/vibecompass-transports.test.mjs). Do not revert or "clean up" any of these; build 11.3 on top of them. tickets.toml entry 3 already says `status = "ready-for-dev"`; it only moves to done after build + verification.'
  - 'RED BASELINE reproduced this session (node probe against the working tree, temp dir, no repo writes): (P1) recordAttribution with the same relPath+blobSha twice appends TWO entries [ai@t1, ide@t2] — no refresh; (P2) all six invalid entries land in the ledger — backslash relPath "src\\win.js", "../escape.js", non-hex blobSha "zz-not-hex", NaN timestampMs (persisted as null), source "robot-sourced", and relPath 123 — and recordAttribution returns undefined for every call; (P3) GREEN already: 600 sequential writes cap at 500 keeping f100..f599; (P4) GREEN already: classifyEdit latest-with-timestamp as above; (P5) GREEN already: with a directory occupying the index path, recordAttribution throws EPERM (after the Epic 10.1 retry ladder) — i.e. the hook catch at scripts/hook-runner.mjs:258 genuinely runs and the existing test tests/vibecompass-transports.test.mjs:928-938 proves one {} line + exit 0.'
  - 'DISK-RESURRECTION TRAP (the reason the save-time merge must change too): saveIndexCache (scripts/anti-rot-engine.mjs:353-371) merges by full JSON.stringify equality (:358-366). If recordAttribution refreshed a key in memory (old copy removed, new copy pushed), the save-time re-read of disk still holds the OLD copy, whose JSON differs (timestampMs/recordedAt) — so the old copy is re-appended and the duplicate returns from disk. Refresh only holds end-to-end if the merge is keyed by relPath+blobSha with latest-stamp-wins. Related latent defect: the 500 cap at :367 only runs inside `if (diskLedger.length > 0)` (:357), so a save with an empty disk ledger skips the cap entirely; make the merge+cap unconditional.'
  - 'FAKE-SHA FIXTURE CHURN: validating blobSha as 40-char hex means every existing test that pushes a NON-40-hex blobSha through recordAttribution breaks unless fixtures are updated — tests/anti-rot-engine.test.mjs:157 ("sha-1"), :345-346 ("sha-a"/"sha-b"), :365 (`sha-${i}`, the 500-cap test), :380 ("b"), :391-392 ("sha-ai"/"sha-ide") plus the matching classifyEdit args at :393-396, :407 (`sha-${i}`), :457-458 ("same"), and the spawned CHILD_WRITER_CODE ledger fixture at :2298 (`sha-entry-${index}`). Entries pushed DIRECTLY into ledger arrays (:434-436) bypass recordAttribution validation and may stay. The vibecompass PostToolUse tests only write real 40-hex git SHAs (asserted via HEX_SHA at tests/vibecompass-transports.test.mjs:37) — no fixture churn there.'
  - 'timestampMs validation design decision (documented so the build does not re-litigate): omitted timestampMs DEFAULTS to Date.now() rather than rejecting, because two existing tests (:380, :407) and the spawned concurrency child (:2298) omit it, and the story invariant is about the WRITTEN entry ("writes a validated {relPath,blobSha,timestampMs,source} entry" — every persisted entry carries a finite timestampMs). A PROVIDED non-finite timestampMs (NaN, Infinity, "12", null) IS rejected. blobSha validation is case-insensitive `/^[0-9a-f]{40}$/i` (git blob SHA-1; getFileBlobSha at scripts/live-repo-engine.mjs:432-437 returns exactly this or null). relPath validation is shape-only and fs-free (see Approach) — containment stays the hook job (Story 11.2) and recordAttribution must not duplicate resolveWorkspacePath.'
  - 'CONCURRENCY BAR: the story verify says "concurrent spawned post-tool hooks leave zero CORRUPT index JSON" — corruption-free, not completeness. The read-merge-write in saveIndexCache has an inherent lost-update window (another writer renames between this writer''s disk re-read :354 and its own rename :370); Epic 10.1 atomic writes make torn/unparseable JSON impossible, but entries can be dropped under races. Mirror the engine''s own bar (tests/anti-rot-engine.test.mjs:2360 asserts `>= 1`): the new hook-level concurrency test must NOT assert all N entries survive. A cross-process lock eliminating the window is a deferred v1.1 candidate.'
deferred:
  - 'Story 11.4 (R4): exit_code-first Bash classification, consistent tool_input alias handling, Bash-write boundary docs; converts `reads every documented tool_input alias before skipping the ledger` (tests/vibecompass-transports.test.mjs:837). Do not touch its TODO test or scripts/hook-runner.mjs:220-243 in 11.3.'
  - 'Cross-process write lock / lease to eliminate the saveIndexCache lost-update window (v1.1 candidate). Out of scope: the 11.3 bar is corruption-free JSON.'
  - 'Load-time sanitization of legacy malformed ledger entries (loadIndexCache stays lenient per Epic 10.2 never-wipe principle; classifyEdit already tolerates legacy duplicates via latest-match).'
  - 'IDE-save hook capture emitting `source: "ide"|"human"` entries (v1 boundary documented at scripts/anti-rot-engine.mjs:1151-1157).'
  - 'Re-keying recordAttribution relPath validation onto resolveWorkspacePath/normalizePathKey canonicalization (fs-touching). 11.3 validates shape only.'
---

<intent-contract>

## Intent

**Problem:** Story 11.3 (`R3`, parent `C6`) hardens the Hook-Window Attribution Ledger itself so every entry ZCode persists to `.zcode/vibe-debrief-index.json` is trustworthy for Epic 12/13 provenance, while adding the missing direct assertions the story's verify names.

At the current baseline (HEAD `0b34f64` + uncommitted Epic 10/11.1/11.2 working-tree edits), `recordAttribution` (scripts/anti-rot-engine.mjs:1839-1852) spreads whatever it is given (`...entry`) into `cache.attributionLedger` and saves. Empirically reproduced this session:

1. **No shape validation (P2, red):** garbage lands in the durable ledger — `relPath: 123`, `"../escape.js"`, `"src\\win.js"`, `blobSha: "zz-not-hex"`, `timestampMs: NaN` (persisted as JSON `null`), `source: "robot-sourced"`. Epic 12/13 consumers (`classifyProvenance` :1145-1176, `updateFogLedger` :1485-1527) then read unvalidated data.
2. **Duplicates accumulate instead of refreshing (P1, red):** recording the same `relPath`+`blobSha` twice (a revert to identical content, or any repeated write) appends a second entry; the ticket requires "refreshes an existing relPath+blobSha entry's timestamp instead of duplicating it".
3. **The save-time merge would resurrect refreshed entries (latent, red):** `saveIndexCache` (:353-371) dedupes by full `JSON.stringify` equality (:358-366), so an in-memory refresh is re-merged against the old on-disk copy (different JSON → re-appended) and the duplicate returns. Also, the 500 cap (:367) only runs when the disk ledger is non-empty (:357).
4. **Missing story assertions:** no test drives 600 sequential writes (the existing cap test does 503, tests/anti-rot-engine.test.mjs:360-374), no test drives concurrent spawned **post-tool hooks** (the existing concurrency suite :2309-2373 spawns direct engine calls, not the hook), and two `TODO:` tests are still unconverted — `attributes an Edit whose path contains a space` (tests/vibecompass-transports.test.mjs:972, its underlying shell-split defect was fixed by Epic 8 Story 1 and it passes today) and `uses the newest matching ledger entry and honors the timestamp argument` (tests/anti-rot-engine.test.mjs:445, passes today because classifyEdit was already fixed by Epic 10 edits).

**Already green (no code change needed):** the 500 cap keeping the newest (P3: 600 writes → f100..f599), `classifyEdit` latest-match + timestamp argument (:1857-1873, P4; the ticket's "find returns the oldest" claim is a stale slice of pre-Epic-10 `classifyProvenance`), the hook's best-effort catch emitting exactly one `{}` line on a forced ledger write error (scripts/hook-runner.mjs:245-258 + :261, proven by tests/vibecompass-transports.test.mjs:928-938 where a directory occupies the index path; P5 confirms the engine deterministically throws EPERM there), and `git hash-object`-based 40-hex blob SHAs even for paths with spaces (scripts/live-repo-engine.mjs:432-437 uses an args-array `runGit`, never a shell string).

**Approach:**

1. **`scripts/anti-rot-engine.mjs` — add a pure, fs-free `validateLedgerEntry(entry)` helper (beside the ledger section :1831-1852) returning `null` or a canonical `{ relPath, blobSha, timestampMs, source }`:**
   - `entry` must be a plain object (`isPlainObject`, :147-149).
   - `relPath`: non-empty string; no NUL bytes; no backslashes (the documented forward-slash workspace-relative contract — the hook's `resolveWorkspacePath` output at scripts/hook-runner.mjs:229 already guarantees this form); not drive-qualified (`/^[a-zA-Z]:/`) and not leading `/` (workspace-relative only); and no `..` or `.` PATH SEGMENT (`entry.relPath.split("/").includes("..")` → reject). This accepts legitimate `..foo.txt`/`src/..bar.mjs` names (Story 11.2 contract) while refusing `"../escape.js"`, `"a/../b.js"`, `"src\\win.js"`, `"/abs.js"`, `"C:/x.js"`, `123`, `""`, and NUL-bearing paths. Deliberately shape-only: no fs calls, no `resolveWorkspacePath` reuse (containment is the hook's job per 11.2; the engine API contract is "canonical forward-slash workspace-relative").
   - `blobSha`: `/^[0-9a-f]{40}$/i` (git blob SHA-1; case-insensitive, stored as given).
   - `timestampMs`: if the key is absent (`undefined`) → default `Date.now()`; if present it must satisfy `Number.isFinite` (rejects `NaN`, `Infinity`, `null`, `"12"`).
   - `source`: one of `"ai" | "human" | "ide"` (the documented `{ai, human, ide}` ledger shape, scripts/anti-rot-engine.mjs:1156).
2. **Rewrite `recordAttribution` (:1839-1852):**
   - Validate first: on invalid → `return false` with NO disk read and NO write (the index file must not even be created).
   - On valid: build the stored entry explicitly as `{ relPath, blobSha, timestampMs, source, recordedAt: Date.now() }` — unknown caller-supplied extra fields are dropped (validated-entry shape integrity; no known caller passes extras).
   - Refresh instead of duplicating: load the cache, drop every existing entry whose `relPath`+`blobSha` matches the new entry (collapses legacy duplicates too), push the new entry at the tail (so it is newest for both `classifyEdit` and the cap), apply the 500 cap, `saveIndexCache`, and `return true`.
   - Keep passing `options` through to `saveIndexCache` (Epic 10 fault-injection contract).
3. **Rewrite the ledger merge in `saveIndexCache` (:353-371) as a keyed latest-wins merge, unconditional cap:**
   - New internal `mergeAttributionLedgers(diskLedger, mine)`: concatenate `[...diskLedger, ...mine]`; per key `relPath + "\u0000" + blobSha` (keyable = plain object with string `relPath` and `blobSha`), keep only the winning copy — greatest stamp (`Number.isFinite(timestampMs) ? timestampMs : Number.isFinite(recordedAt) ? recordedAt : 0`), ties preferring the saving writer's (`mine`) copy and, within one list, the later position; surviving entries keep their concatenated order (disk prefix, then mine); keys occurring once pass through untouched; NON-keyable legacy entries (garbage from pre-validation ledgers) keep the existing `JSON.stringify` dedupe and are preserved — never wiped (Epic 10.2 principle).
   - Replace the `if (diskLedger.length > 0) { ... }` block: always `cache.attributionLedger = mergeAttributionLedgers(diskLedger, mine).slice(-500)` — the cap now applies even when the disk ledger is empty.
4. **`classifyEdit` (:1857-1873): NO change** — it already implements the timestamp limit, latest-match, and the documented fallback to all matches when none are within the limit, and already tolerates legacy on-disk duplicates (which can still exist in older index files since loads stay lenient).
5. **`scripts/hook-runner.mjs`: NO change** — the post-tool block (:245-258) already writes exactly `{ relPath: fileRel (contained, forward-slash), blobSha (40-hex or the call is skipped), timestampMs: Date.now(), source: "ai" }` inside the best-effort try/catch that guarantees the single `{}` frame (:261). The story's "forced ledger write error still yields exactly one {} line" is already covered by tests/vibecompass-transports.test.mjs:928-938 (directory at the index path → recordAttribution throws EPERM per P5 → catch → `["{}"]`, exit 0); keep it green.
6. **Tests — convert, extend, and add (names are the stable references, per epic-attribution-ledger.md:62):**
   - tests/anti-rot-engine.test.mjs, `anti-rot-engine attribution ledger` describe (:340-464):
     - NEW `rejects invalid entry shapes without writing`: table-driven; for every invalid case (`null`, `42`, `"x"`, `[]`, relPath 123/`""`/`"src\\win.js"`/`"../escape.js"`/`"a/../b.js"`/`"/abs.js"`/`"C:/x.js"`/NUL-bearing, blobSha `"sha-a"`/`""`/39-char/41-char/non-hex/`123`, timestampMs `NaN`/`Infinity`/`"12"`/`null`, source `"robot"`/`undefined`) assert `recordAttribution(...) === false` and the index file was never created (and, with a pre-seeded index, stays byte-identical with no `.tmp` stray). Assert a VALID entry returns `true`, lands with all five fields (`recordedAt` a number), and that an omitted `timestampMs` defaults to a finite number.
     - UPDATE the 500-cap test (:360-374): 503 → **600** sequential writes; keep `length === 500`, first evicted-keep boundary now `f100.js` first / `f599.js` last; switch fixtures to 40-hex (`${String(i).padStart(3, "0")}${"a".repeat(37)}`).
     - NEW `refreshes a duplicate relPath+blobSha instead of duplicating it`: record key (m.js, shaX) `ai@t1`, then a distinct key, then (m.js, shaX) `ide@t2` → ledger length 3 (NOT 4), the m.js entry appears ONCE, at the tail, with `source: "ide"`, `timestampMs: 2`, fresh `recordedAt`; survives a disk round-trip (`readIndex`).
     - NEW keyed-merge regression `collapses a refreshed key instead of resurrecting the stale disk copy` (sibling of the interleaved-writers test :422-443): seed disk with `a@t1` via `seedIndex`; load, replace the cache's ledger with `a@t2` (simulating an in-memory refresh), `saveIndexCache`; `readIndex` shows exactly ONE entry for the key, with stamp 2 (the old JSON.stringify merge would have persisted both `a@t1` and `a@t2`). Keep the existing distinct-key interleave test green.
     - CONVERT the TODO test (:445-463): drop the `TODO: ` prefix and the stale "find() returns the oldest" comment; because recordAttribution can no longer mint same-key duplicates, seed the two entries DIRECTLY via `seedIndex` (ai@t1 + ide@t2, same relPath+blobSha — legacy-duplicate simulation, which loads still permit); assert `classifyEdit(ws, "m.js", sha, 2) === "human"` (latest within the limit), `classifyEdit(ws, "m.js", sha, 1) === "ai"` (the timestamp argument binds), and `classifyEdit(ws, "m.js", sha) === "human"` (latest overall).
     - UPDATE fixtures to 40-hex everywhere entries flow through `recordAttribution`: :157 (`"sha-1"`), :345-346, :365, :380, :391-392 + matching classifyEdit args :393-396, :407, :457-458; and the spawned CHILD_WRITER_CODE ledger fixture (:2298 `sha-entry-${index}` → 40-hex, e.g. `${"a".repeat(37)}${String(index).padStart(3, "0")}`) so the Epic 10 concurrency suite (:2309-2373) stays green under validation.
   - tests/vibecompass-transports.test.mjs, `PostToolUse attribution ledger` describe (:760-1133):
     - CONVERT the TODO test (:972-998) `attributes an Edit whose path contains a space`: drop the `TODO: ` prefix and the stale pre-Epic-8 review comment (the shell-split defect is fixed; keep the passing assertions) and extend it to the story's validated-entry contract: `relPath "sp ace.mjs"`, `blobSha` matches HEX_SHA, `source === "ai"`, `typeof timestampMs === "number"`, and stdout is exactly `["{}"]`.
     - UPDATE `appends one entry per Write and reuses the same relative key for repeated edits` (:792-813) for refresh semantics — its own fixture writes `src/a.mjs` twice with UNCHANGED content, so the second recordAttribution now refreshes: expect ledger length **2** (not 3), relPaths `["src/a.mjs", "src/b.mjs"]`, the a-entry still carrying the same blobSha, and the refreshed `recordedAt` from the Edit run. Rename to reflect the contract (e.g. `appends one entry per Write and refreshes a repeated edit of identical content`) and keep the state-file assertions.
     - NEW `concurrent spawned post-tool hooks leave zero corrupt index JSON` ({ skip: needsGit }): `createVibeFixture()`; pre-write 7 real files (6 distinct + 1 shared `src/shared.mjs`); fire 8 concurrent `runHookRunner("post-tool", ...)` Edit payloads via `Promise.all` (truly parallel child processes — helpers.mjs:431-499 uses async `spawn`, and each child writes a unique `.tmp` sibling via pid+timestamp, scripts/anti-rot-engine.mjs:42-48); assert every child exited 0 with stdout exactly `["{}"]`; then `JSON.parse(readFileSync(indexPath))` succeeds, `attributionLedger` is an array, EVERY present entry is valid-shaped (string relPath, HEX_SHA blobSha, finite timestampMs, source `"ai"`), each `relPath+blobSha` key appears at most once (the shared file collapses via the keyed merge), `readdirSync(<ws>/.zcode)` has no `*.tmp`/`*.corrupt*` strays, and the state file still parses. Assert entry count `>= 1` (lost-update window is a documented v1 boundary — see warnings), mirroring the engine's own bar at tests/anti-rot-engine.test.mjs:2360.
     - KEEP GREEN untouched: `records an Edit in the workspace and still emits exactly one {} frame` (:761-790 — already asserts the validated 4-field entry), `stays best-effort when attribution cannot run` (:912-943 — this IS the forced-ledger-write-error proof), `skips the ledger for non-Edit/Write tools and for Bash commands` (:863-890), the containment tests (:892-1133), Story 11.4's TODO test (:837), and tests/transports-and-sync.test.mjs:1069-1107 (touched-file/Bash assertions only).

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
- Keep `scripts/anti-rot-engine.mjs` pure with respect to stdio; `validateLedgerEntry`/`mergeAttributionLedgers` must be fs-free (merge reads only the in-memory arrays — the existing single disk re-read at :354 stays).
- Hook stdout stays strictly the single lifecycle JSON line: do not touch scripts/hook-runner.mjs:245-263 at all.
- Ledger writes only through `saveIndexCache`/`atomicWriteJson` (the Epic 10.1 unique-tmp atomic path); the 500-entry bound holds at record time AND merge time.
- Keep the Epic 10 fault-injection options (`{ fs, retryDelaysMs, sleepSync }`) flowing through `recordAttribution(..., options) → saveIndexCache` unchanged; the atomic-write fault tests (:2033-2270) must stay green.
- Preserve legacy on-disk data: loads stay lenient (no load-time sanitization), non-keyable ledger entries survive the merge, and `classifyEdit` keeps its all-matches fallback for ledgers with no entry inside the timestamp limit.
- Keep all fixtures inside `os.tmpdir()` via the existing helpers; no temp dirs in REPO_ROOT.

**Never:**
- Never add fs-based path canonicalization (`resolveWorkspacePath`/`normalizePathKey`) inside `recordAttribution` validation — containment belongs to the hook (Story 11.2); 11.3 validates shape only.
- Never modify `classifyEdit` (:1857-1873), `classifyProvenance` (:1145-1176), `updateFogLedger` (:1485-1527), or `loadIndexCache` (:328-346).
- Never assert that all concurrent writers' entries survive — the read-merge-write lost-update window is a documented v1 boundary; the bar is corruption-free JSON.
- Never touch Story 11.4's scope: the `TODO: reads every documented tool_input alias` test (tests/vibecompass-transports.test.mjs:837), `tool_input` alias extraction, Bash `exit_code`/output classification (scripts/hook-runner.mjs:220-243).
- Never leave a new `TODO: ` prefix in test names this story converts; never renumber or rewrite unrelated `TODO:` tests.
- Never mark ticket `11.3` done in `tickets.toml` during planning; it moves to done only after build + full verification.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Valid Edit post-tool payload | Hook writes `{ relPath: "sp ace.mjs", blobSha: <40-hex>, timestampMs: Date.now(), source: "ai" }` | One 5-field entry `{relPath, blobSha, timestampMs, source, recordedAt}` in `.zcode/vibe-debrief-index.json`; hook stdout exactly `["{}"]`, exit 0 | Best-effort catch (:258) still owns any throw |
| Invalid entry (each field) | `relPath: 123` / `""` / `"src\\win.js"` / `"../escape.js"` / `"a/../b.js"` / `"/abs.js"` / `"C:/x.js"` / NUL; `blobSha` non-40-hex or non-string; `timestampMs` NaN/Infinity/`"12"`/`null`; `source` outside `{ai,human,ide}`; entry not a plain object | `recordAttribution` returns `false`; NO disk read/write; index file stays absent (or byte-identical when pre-seeded); no `.tmp` stray | Silent no-op — validation must never throw |
| Omitted `timestampMs` | `{ relPath, blobSha, source }` | Defaults to `Date.now()`; stored entry still carries all five fields | Documented default; two existing tests (:380, :407) rely on it |
| Duplicate relPath+blobSha | Re-record the same key with newer `timestampMs`/`source` | Existing same-key entries removed, fresh entry pushed at the TAIL; ledger has ONE entry for the key with the newest stamp | Refreshed entry can never be evicted by the cap while newer entries exist |
| 600 sequential writes (distinct keys) | 600 `recordAttribution` calls | Ledger length exactly 500; oldest evicted; `f100..f599` survive (newest last) | Cap re-applied at merge time even when the disk ledger is empty |
| Refreshed key + stale disk copy | In-memory cache holds `key@t2`; on-disk ledger holds `key@t1` | Keyed merge keeps ONE entry — stamp 2 (the old JSON.stringify merge would persist both) | Ties prefer the saving writer's copy |
| Two writers, distinct keys | writerA pushes `a`, writerB pushes `b` (interleaved loads) | Both keys present exactly once each (existing :422-443 test stays green) | Non-keyable legacy entries keep JSON dedupe and survive |
| `classifyEdit` over legacy duplicates | Ledger `[ai@t1, ide@t2]` same relPath+blobSha | `(timestamp=2)` → `human` (latest within limit); `(timestamp=1)` → `ai` (limit binds); no timestamp → `human` (latest overall) | No engine change; fallback to all matches when none qualify stays |
| Forced ledger write error | Directory occupies `.zcode/vibe-debrief-index.json`; Edit payload | `recordAttribution` throws EPERM after the retry ladder; hook catch swallows; stdout exactly `["{}"]`, exit 0 (existing :928-938 proof, P5) | Engine error propagates to the hook boundary only |
| Concurrent spawned post-tool hooks | 8 parallel hook processes (6 distinct files + 2 on one shared file) | Index file always parses as complete JSON; every present entry valid-shaped; the shared key appears at most once; zero `.tmp`/`.corrupt*` strays; count `>= 1` (races may drop entries — documented) | Atomic temp+rename (Epic 10.1) makes torn JSON impossible; temp names are pid+timestamp unique |
| Legacy malformed entries on disk | Pre-validation index with garbage entries | Never wiped on save; skipped by keying, preserved via JSON dedupe | Epic 10.2 never-wipe principle |

</intent-contract>

## Code Map

Baseline observed 2026-12-01 on the working tree at HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10 / 11.1 / 11.2 edits:
- `node --test "tests/*.test.mjs"` → exit `0`; `587` tests across `84` suites: `585` pass, `0` fail, `2` skipped (win32 control-char filename skips), `0` todo; ~32s.
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`; `115` tests: `115` pass, `0` fail, `0` skipped, `0` todo; ~3.6s.
- Ledger probe (temp dir, this session): P1 duplicates accumulate (2 entries for one key); P2 six invalid shapes land in the ledger (incl. `relPath: 123`, `"../escape.js"`, `"zz-not-hex"`, `NaN→null`, `"robot-sourced"`) and `recordAttribution` returns `undefined`; P3 600 writes → 500 (f100..f599) — cap already correct; P4 classifyEdit latest-with-timestamp already correct; P5 directory-at-index-path → `recordAttribution` throws EPERM (retry ladder then rethrow).

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - `:353-371` — rewrite `saveIndexCache`'s ledger handling: new internal `mergeAttributionLedgers(diskLedger, mine)` (keyed latest-wins per relPath+blobSha, ties prefer the saving writer, concatenated disk-then-mine order, non-keyable legacy entries keep JSON.stringify dedupe) + unconditional `slice(-500)` cap (replacing the `if (diskLedger.length > 0)`-guarded JSON.stringify merge at :357-368).
  - `:1831-1852` — add pure `validateLedgerEntry(entry)` (shape-only per the Approach) and rewrite `recordAttribution` (validate → `return false` no-op; else build the explicit 5-field stored entry, drop same-key entries, push at tail, cap, save, `return true`; keep `options` passthrough).
- `tests/anti-rot-engine.test.mjs`:
  - `:340-464` (ledger describe): new validation table test; update `:360-374` (600 writes, 40-hex fixtures); new refresh test; new keyed-merge regression (sibling of `:422-443`); convert `:445-463` (drop `TODO: `, seed duplicates via `seedIndex`, add timestamp-binding assertions); 40-hex fixture updates at `:157`, `:345-346`, `:380`, `:391-396`, `:407`, `:457-458`.
  - `:2298` — 40-hex fixture for the spawned CHILD_WRITER_CODE ledger entry (keeps `:2309-2373` concurrency suite green under validation).
- `tests/vibecompass-transports.test.mjs`:
  - `:972-998` — convert `TODO: attributes an Edit whose path contains a space` (drop prefix + stale comment; add `source`/`timestampMs` assertions).
  - `:792-813` — update `appends one entry per Write...` for refresh semantics (length 3 → 2; a-entry refreshed; rename to reflect the contract).
  - After `:1133` (end of the `PostToolUse attribution ledger` describe) — new `concurrent spawned post-tool hooks leave zero corrupt index JSON` test (8 parallel `runHookRunner` children; parse + shape + key-uniqueness + no-stray assertions; `{ skip: needsGit }`).

Read-only references (do not modify):
- `scripts/anti-rot-engine.mjs:328-346` (`loadIndexCache` stays lenient), `:42-48` (unique sibling temp names), `:1145-1176` (`classifyProvenance` — latest-match, consumes ledger), `:1485-1527` (`updateFogLedger` — consumes ledger), `:1857-1873` (`classifyEdit` — already compliant; do not touch).
- `scripts/hook-runner.mjs:217-263` (post-tool branch; entry already valid; catch + single `{}` frame proven).
- `scripts/live-repo-engine.mjs:432-437` (`getFileBlobSha`: `git hash-object --` args-array → 40-hex or `null`).
- `tests/vibecompass-transports.test.mjs:37` (HEX_SHA), `:42-49` (needsGit), `:105-114` (createVibeFixture), `:761-790` (validated-entry assertions), `:837` (Story 11.4 TODO — untouched), `:912-943` (forced-write-error proof — stays green).
- `tests/transports-and-sync.test.mjs:1069-1107` (older post-tool tests — stay green).
- `tests/helpers.mjs:431-499` (`runNodeProcess` async spawn), `:513-535` (`runHookRunner`).

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/anti-rot-engine.mjs` — Add pure `validateLedgerEntry` (plain-object entry; relPath non-empty forward-slash string, no NUL/backslash/drive-qualifier/leading-slash, no `..`/`.` path segment — `..foo.txt` accepted; blobSha `/^[0-9a-f]{40}$/i`; timestampMs finite or defaulted to `Date.now()` when omitted; source in `{ai,human,ide}`) and rewrite `recordAttribution` to validate (return `false`, no disk write on invalid), store the explicit 5-field entry, refresh same-key entries to the tail, keep the 500 cap, and return `true` on success with the `options` passthrough intact.
- [ ] `scripts/anti-rot-engine.mjs` — Replace `saveIndexCache`'s JSON.stringify ledger dedupe with `mergeAttributionLedgers` (keyed latest-wins by relPath+blobSha, ties prefer the saving writer, non-keyable legacy entries preserved via JSON dedupe) and make the `slice(-500)` cap unconditional (also when the disk ledger is empty).
- [ ] `tests/anti-rot-engine.test.mjs` — Add the invalid-shape table test (no write on reject; valid entry returns `true` with all five fields; omitted timestampMs defaults); extend the cap test to 600 sequential writes with 40-hex fixtures; add the refresh test (same key recorded twice → one tail entry with newest stamp); add the keyed-merge regression (refreshed key must not resurrect from disk); convert `TODO: uses the newest matching ledger entry and honors the timestamp argument` (drop prefix + stale comment, seed two same-key entries via `seedIndex`, assert `t=2` → human, `t=1` → ai, no-timestamp → human); update all recordAttribution-fed fixtures to 40-hex (`:157`, `:345-346`, `:365`, `:380`, `:391-396`, `:407`, `:457-458`, `:2298`).
- [ ] `tests/vibecompass-transports.test.mjs` — Convert `TODO: attributes an Edit whose path contains a space` (drop prefix + stale pre-Epic-8 comment; assert relPath/blobSha/source/timestampMs + exactly one `{}` frame); update `appends one entry per Write...` for refresh semantics (2 entries, a-entry refreshed, renamed); add the concurrent spawned post-tool hooks test (8 parallel children → index parses, entries valid-shaped, each key at most once, no `.tmp`/`.corrupt*` strays, count `>= 1`, every child `["{}"]` + exit 0).
- [ ] Run the full verification gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`), `node --check`, and the grep invariants below; confirm zero regressions and no new `TODO:` prefixes.

**Acceptance Criteria:**
- Given any invalid entry shape (non-object, non-string/empty/backslash/escaping/drive-absolute/NUL relPath, non-40-hex blobSha, non-finite provided timestampMs, source outside `{ai,human,ide}`), when `recordAttribution` runs, then it returns `false`, performs no disk read-modify-write, and the index file is absent or byte-identical — and a spawned post-tool hook still emits exactly `["{}"]` with exit 0.
- Given a valid Edit post-tool payload, when the hook records it, then `.zcode/vibe-debrief-index.json` holds exactly one `{relPath, blobSha, timestampMs, source, recordedAt}` entry with a 40-hex `blobSha`, a finite `timestampMs`, and `source: "ai"`.
- Given a second `recordAttribution` for the same relPath+blobSha, when it is recorded, then the ledger contains ONE entry for that key — refreshed to the newer timestampMs/source/recordedAt at the array tail — both in memory and after a disk round-trip (the save-time merge must not resurrect the stale copy).
- Given 600 sequential writes with distinct keys, when the ledger is read back, then exactly 500 entries remain and they are the newest (write #100 first, write #600 last).
- Given a ledger holding two same-relPath+same-blobSha entries (legacy duplicates), when `classifyEdit` runs with timestamp 2, then it returns `human` (the later `ide` entry wins); with timestamp 1 it returns `ai` (the argument binds); without a timestamp it returns `human`.
- Given a directory occupying the index path (forced ledger write error), when a spawned post-tool Edit runs, then recordAttribution throws inside the hook, the catch swallows it, stdout is exactly `["{}"]`, and the exit code is 0.
- Given 8 concurrent spawned post-tool Edit hooks (6 distinct files + 2 on one shared file), when all have exited, then `.zcode/vibe-debrief-index.json` parses as complete JSON, every present entry is valid-shaped, no relPath+blobSha key appears twice, and `.zcode` contains no `.tmp`/`.corrupt*` strays (entry count `>= 1`; lost entries under races are the documented v1 boundary).
- Given the full gate, when it runs, then `node --test "tests/*.test.mjs"` shows 0 fail / 0 todo with only the 2 pre-existing win32 skips, `node scripts/check-version-sync.mjs` exits 0, and `grep -rn "TODO: attributes an Edit whose path contains a space\|TODO: uses the newest matching ledger entry" tests/` finds nothing.

## Verification

**Commands (to execute during the build step):**
- `node --check scripts/anti-rot-engine.mjs` → exit `0`.
- `node --test tests/anti-rot-engine.test.mjs tests/vibecompass-transports.test.mjs` → exit `0`, `0` fail; both converted tests pass WITHOUT the `TODO: ` prefix; new validation/refresh/keyed-merge/600-write/concurrency cases pass; Epic 10 atomic-write + concurrency suites stay green.
- `grep -n "validateLedgerEntry\|mergeAttributionLedgers" scripts/anti-rot-engine.mjs` → matches definitions and call sites; `grep -c "TODO: " tests/anti-rot-engine.test.mjs tests/vibecompass-transports.test.mjs` → no new occurrences (Story 11.4's test at vibecompass `:837` remains).
- `grep -n "recordAttribution" scripts/hook-runner.mjs` → unchanged call site (no hook edits in this story).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`; `587+` tests, `0` fail, `2` skipped (win32 control-char skips), `0` todo; all 4 version locations synced to `0.4.0`.
