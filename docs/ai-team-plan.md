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

## 6. Orchestration hooks (automated)
Claude is the orchestrator and single writer. It calls other AIs as read-only advisors:
- `scripts/ai/ask-codex.sh review [base-ref]` runs Codex (GPT) as Proofreader on `git diff <base-ref>`.
- `scripts/ai/ask-codex.sh brains "<question>"` asks Codex for a spec (formula, source, evidence label, Vitest cases).
- Both run `codex exec --sandbox read-only` on a `git archive` snapshot of tracked files only, so ignored private files (`pipeline/match_screenshots/`, `match_log.json`) are never visible. Reports land in `docs/ai-reports/`.
- Freebuff has no headless mode (interactive only), so it stays manual: paste `docs/ai-review-brief.md` and treat its input as public.
- Gemini/Anti-Gravity: no CLI is installed here. Add a sibling script when one is.
Loop per slice: `brains` -> Claude implements and runs gates -> `review` -> Claude verifies each finding against the code, fixes confirmed ones, and records the result in HANDOFF.md.
