# Wild Rift Data Engine — Gemini / Antigravity Rules & Project Map

Read `HANDOFF.md` ("Current state" section) first for status, open work and standing rules.
This file is a mirror of `CLAUDE.md` (same rules for every AI: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`). Keep the three in step. Written for: Gemini / Antigravity.

## Architecture
- `/pipeline`: Python 3.12 (`pipeline/.venv`, `httpx`) fetching public Tencent CN endpoints (`hero_list.js`, `hero/{id}.js`, `equip.js`, `rune.js`) and merging with `pipeline/overrides.json` + `pipeline/cn_en_dictionary.py`.
  - Core CN champion/item flat stats are fixed-point integers scaled by `10,000` (`cd` is unscaled; `attackspeed`/`attackspeedperlevel` divide by `100`).
  - Run order: `parse_cn_champions.py --cache` -> `parse_cn_items.py` -> `parse_cn_runes.py` -> `fetch_cn.py`.
- `/app`: Vite + React + TypeScript + Vitest + `oxlint`.
  - `app/src/engine/`: pure math (no React). `app/src/components/`: UI. `app/public/api/latest/`: static JSON API.
  - Verification command: `cd app && npm test && npm run lint && npm run build`.

## Repo guardrails (same as AGENTS.md / GEMINI.md)
- Never overwrite hand-calibrated abilities or `kitPassive` in `pipeline/overrides.json`.
- Keep pure combat math strictly inside `app/src/engine/` (no React imports).
- Every math or shop-rule change must add a Vitest test in `app/src/engine/calculator.test.ts`.

## Working autonomy (owner decision, 2026-12-05)
- The AI may read any file and run any terminal command it judges useful (tests, builds, `npm run dev`, pipeline scripts, git, calling other AIs via `scripts/ai/`), without asking first.
- Every change, command with side effects, and optimization must be explained to the owner in plain English as it happens.
- **End-of-work summary (required):** finish every task with a short, simple summary: what changed, why, what was verified, and what is left. No jargon where plain words work.
- Still requires the owner's explicit word (these are hard to undo or affect other people): `git push`, rewriting git history, deleting data that is not regenerable, and sending private data anywhere (rules 4 and 7 below stay absolute).

## Multi-AI handoff rules
Roles: **Brains** (specs/formulas), **Coder** (implements), **Proofreader** (independent review). Roles may be filled by different AIs; the rules below apply to all of them.
1. **One writer per branch.** Only one AI edits the repo at a time. Others advise or review via diffs.
2. **Tests decide disputes.** If an opinion conflicts with a failing test, the test wins until the test is shown to be wrong with a source.
3. **Every Wild Rift number needs a source,** and is labeled on the Evidence Ladder:
   - **Measured:** observed data with explicit source and date (e.g. `CN Diamond+ · statDate`).
   - **Modeled:** deterministic math from verified stats, formula inspectable (`Verified Kit` vs `Estimated Kit`).
   - **Heuristic:** strategic rule/opinion, labeled qualitatively; never disguised as precise `% WR`.
   Unsourced numbers must be marked `Estimated`/`Heuristic`, never `Measured`.
4. **No APK, client binaries, or memory extraction.** No AI may decompile, extract, or import Wild Rift client code, APK contents, or game memory. Data comes only from public Tencent CN endpoints, official Riot patch notes, and ToS-safe Practice Tool verification.
5. **Different model reviews than wrote.** The proofreader must not be the model that wrote the diff.
6. **Update `HANDOFF.md`** at the end of every slice (what changed, what's next, any new flaws).
7. **Never commit private data:** personal match logs, screenshots, `.env`, credentials. `pipeline/match_screenshots/` and `match_log.json` stay git-ignored.
8. **Orchestration (manual since 2026-12-05):** Claude does NOT call other AIs. The owner pastes prompts from `docs/ai-prompts.md` into Codex, Antigravity and FreeBuff and returns their reports. Claude writes the prompt, verifies every finding against the code before acting, and records scores in `docs/ai-team-plan.md`. `scripts/ai/` stays in the repo for optional use only if the owner asks.
9. **Every request for another AI is a `.md` task file (owner decision, 2026-12-05).** Whenever input is needed from Codex, Antigravity/Gemini, FreeBuff or any other AI, Claude writes the task as `docs/ai-tasks/YYYY-MM-DD-<ai>-<topic>.md` (use `docs/ai-tasks/TEMPLATE.md`) and tells the owner the path. The owner pastes or uploads that one file. The reply is saved under `docs/ai-reports/` and verified against the code before anything is changed. No prompts in chat only.
10. **Game-fact conventions learned from the Practice Tool (Measured, owner):** damage on screen is a whole number, usually rounded up (not always: Ambessa R showed 111.1 as 111); 100 armor halves physical damage; "verified kit" means tooltip-checked, not hit-tested; ask for ranks and the dummy's state with every reading; never fit a number without the tooltip (this caused the wrong Jax W change).

11. **Antigravity IDE workflow (2026-12-06):** all three AIs share this one repo inside Antigravity IDE; handoffs are file paths, not pasted text. Roles, slice loop and guardrails: `docs/ai-workflow-antigravity-ide.md`. It refines, and never overrides, rules 1-10.
