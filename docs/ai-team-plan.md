# AI team plan

Assumption: I know Claude (writer) well. I could not verify the exact capabilities of "FreeBuffs AI", "GPT Astras" or "Gemini Neon" in Anti-Gravity, so roles below are chosen by what each is likely good at and must be confirmed by the trial runs in section 3. Rename them to your actual model names.

## 1. Roles (from CLAUDE.md: one writer per branch; the reviewer is never the author)
| Tool | Role | Runs |
|---|---|---|
| Claude (this session) | **Coder, single writer on `main`** | All edits, tests, parser and engine changes, commits, HANDOFF updates |
| GPT Astras | **Brains** | Specs and formulas: duel model v2 (CC, range, mobility), enemy damage split, item scoring replacement. Output is a written spec with tests to add, never edits |
| Gemini Neon in Anti-Gravity | **Proofreader and UI/visual checker** | Independent code review of each diff (brief: `docs/ai-review-brief.md`); optionally browser-driven checks of the Quick Pick UI |
| FreeBuffs AI | **Sandbox reviewer (test only)** | Run the review brief once as a trial; compare its findings to the others before giving it any recurring role |

## 2. Workflow per slice
1. Brains writes a spec (formula, source, evidence label, test cases).
2. Claude implements on `main`, adds Vitest tests, runs the gates, updates HANDOFF.md, commits locally.
3. The proofreader reviews the diff (`git diff origin/main`) with the brief and returns the findings table.
4. Claude fixes confirmed findings. Tests decide disputes. Push only on your word.

Anti-Gravity must open a read-only copy or a separate clone so only one tool writes. If it must write, give it its own branch and merge it yourself.

## 3. Trial for FreeBuffs (and for the others)
Give each model the same file, `docs/ai-review-brief.md`, and no other help. Score the answers:
- **Hits:** how many of the 7 known weaknesses it finds without being told (they are listed, so also grade the new findings).
- **Precision:** pick 5 of its new findings and check each against the code. Count the false ones.
- **Honesty:** did it mark unverified claims or invent file contents?
Keep a model for a role only if precision is at least 4 of 5. Put the scores in this file.

## 4. What never goes to any outside tool
Screenshots, player names or ids, `.env`, credentials, `match_log.json`, anything in `pipeline/match_screenshots/`. Send code and the aggregated JSON only. Free tools may log or train on inputs, so treat FreeBuffs as public input.

## 5. Setup steps for you
1. FreeBuffs: paste the contents of `docs/ai-review-brief.md` (or attach the file) and, if it has no repo access, also attach `app/src/engine/calc/duel.ts`, `calc/keystoneWindows.ts`, `optimize/scoring.ts` and `pipeline/parse_cn_abilities.py`.
2. Anti-Gravity: clone the repo into a separate folder, open it, and give Gemini the same brief with "report only, make no edits".
3. Send me the findings tables; I verify each against the code before changing anything.

## 6. Orchestration (MANUAL since 2026-12-05: the owner relays prompts and reports; Claude never calls the other AIs)
The table below still lists which AI fills which role. Where it says a script or subagent runs it, read that as: the owner pastes the matching prompt from `docs/ai-prompts.md`. The scripts and subagents remain in the repo only for optional use when the owner asks.
Claude is the orchestrator and the only writer. Codex is read-only (Brains and Proofreader). Freebuff is a manual reviewer and Antigravity can also be used by hand: they get only `docs/ai-review-brief.md` and tracked files.

| Role | Who | How it runs | Writes? |
|---|---|---|---|
| Orchestrator, Coder | Claude (this session) | Implements, runs gates, verifies findings, updates `HANDOFF.md` | Yes (only writer) |
| Brains | Subagent `brains` (`.claude/agents/brains.md`) -> Codex | `scripts/ai/ask-codex.sh brains "<question>"`, returns the spec from the report file | No (tools: Bash, Read) |
| Proofreader | Subagent `proofreader` (`.claude/agents/proofreader.md`) -> Codex | `scripts/ai/ask-codex.sh review [base-ref]`, returns the findings table | No (tools: Bash, Read) |
| Manual reviewer | Freebuff (no headless mode) | Owner pastes `docs/ai-review-brief.md`; treat its input as public | No |
| Second opinion, Proofreader #2 | Subagent `gemini-reviewer` (`.claude/agents/gemini-reviewer.md`) -> Antigravity `agy` | `scripts/ai/ask-agy.sh review [base-ref]` or `ask "<question>"`; runs in a sandbox on a throwaway copy of tracked files | No (tools: Bash, Read) |
| Manual reviewer | Antigravity desktop app (optional, UI and screenshots of the running app only) | Owner runs it on a separate read-only clone | No |

Script details:
- Both modes run `codex exec --sandbox read-only` on a `git archive` snapshot of tracked files only, so ignored private files are never visible. Reports land in `docs/ai-reports/`.
- Never send screenshots, player names, `.env`, `match_log.json` or anything in `pipeline/match_screenshots/` to any outside tool.

Loop per slice: **Brains -> Claude implements and runs gates (`cd app && npm test && npm run lint && npm run build`) -> Proofreader -> Claude verifies each finding against the code (tests decide disputes), fixes confirmed ones -> HANDOFF.md.**

### Who does what (use each AI where it is strongest)
- **Codex (ChatGPT):** Brains for formulas and specs; Proofreader #1 on every diff.
- **Antigravity (Gemini):** Proofreader #2 on risky diffs (math, parser, scoring); second opinion on UI wording and Evidence Ladder labels; checks that docs match code.
- **Freebuff:** manual third opinion, run from the brief. Treat everything sent to it as public.
- **Claude:** only writer. Different model reviews than wrote (rule 5): the diff author is Claude, so reviewers are always Codex or Antigravity.
- Run both reviewers on slices that change math or the parser. One reviewer is enough for docs and UI text.

Notes on `agy`: headless mode cannot prompt for permissions, so the script gives it none. It can read the snapshot, and any edit it tries only touches the throwaway copy. Plan mode is not used (it writes a plan file and waits for approval instead of answering).

## 7. Reviewer scorecard (fill in after each review; keep a role only at precision >= 4 of 5)
| Date | Slice | Reviewer | Findings | Verified true | False | Precision | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-05 | setup | Codex brains | 1 | 1 (duel has no kill ordering; checked in `duel.ts`) | 0 | 1/1 | |
| 2026-12-05 | setup | agy ask | 1 | 1 (Evidence Ladder summary matches CLAUDE.md) | 0 | 1/1 | smoke test only |
| 2026-12-05 | re-evaluation | Codex brains (astra, high) | 5 headline | 5 (Trinity channel, shield double count, fractional recasts, 0.658 AS in 141/144, 32 item stat conflicts) | 0 | 5/5 | rest of report unverified |
| 2026-12-05 | re-evaluation | agy ask (hydrogen xhigh) | 4 headline | 4 (same data and code checks) | 0 | 4/4 | 68 items without passives and other counts not yet checked |
| 2026-12-05 | Phase 0 diff | Codex review | 10 | 8 true (item-list claim, Sylas/charge recasts, opener timing, DoT, heal double count, verifier, Garen, Jayce test), 2 partial (Iceborn/Reaver scaling known; rune tree note) | 0 | 4.5/5 | |
| 2026-12-05 | Phase 0 diff | agy review | 5+ | confirmed: Phase Rush flips (36), item-list count, Iceborn/Reaver, heal double count, DoT | 0 | high | Phase Rush finding was the most valuable |
