# Project history and AI-model decision guide

Written 2026-12-05 from the git log (80 commits, 2026-11-28 to 2026-12-05), `HANDOFF.md`, and the Claude sessions. Authorship by tool is **not recorded in commits**, so Phase 1-2 attribution is inferred (marked "inferred"). Everything else is from commits or from work done in these Claude sessions.

## Phase 1: Prototype build-out (2026-11-28 to 2026-11-30, inferred: other AI tools, `.antigravityignore` suggests Anti-Gravity)
- Engine and shop: Patch 7.3g item and boot catalog, armor-pen unification, rune data, 14 calibrated top-lane champions, 143-champion subclass taxonomy, Counter Triangle, Kit DNA analyzer, DoT/aura DPS, simulated WPA engine.
- UI: CN win/pick/ban stats panel, Custom Build Analyzer, 5v5 Draft and Composition Advisor.
- Risk created: many hand rules and hard-coded champion ID lists (the source of today's dead-ID bugs).

## Phase 2: Scale and beta prep (2026-12-01 to 2026-12-03, inferred: other AI tools)
- Audits of all 144 champions (waves 1-6), live win-probability bar, comp radar, locked core + flex slots, item picker with swap deltas, Match Log bridge, 2x2 matchup matrix, purchase order.
- Multi-site Benchmark Arena and a 2,895-entry matchup database; scrapers for WildRiftFire and WR-META (later removed for policy reasons).
- 588 presets with an automated auditor (5 items + Tier-3 boots, unique groups).
- Stop-ship cleanup: privacy removal of the personal match log and screenshots from the tree (still in git history), honest preset attribution, evidence badges (Evidence Ladder), legal full rune pages.
- Sprint 2: 15-second mobile Quick Pick, code-split Advanced Lab, offline PWA.

## Phase 3: Multi-AI setup and refactor (2026-12-04, Claude sessions)
- Added `CLAUDE.md`, `README.md`, `HANDOFF.md`, `PROJECT_CONTEXT.md` and the multi-AI role rules (one writer, tests decide, different model reviews).
- Flaw 1 bake-off prompt and blind judging rubric (`docs/bakeoff/`).
- Golden snapshot test of all 144 champions as a refactor safety net.
- Mechanical split of `calculator.ts` into `engine/calc/` and `optimizer.ts` into `engine/optimize/` (barrels keep the public API; snapshot unchanged).
- Patch 7.3 rules: attack speed cap 3.0, ability unlock/rank model, Benchmark Arena slicing fix.

## Phase 4: Accuracy work (2026-12-05, Claude sessions)
1. **Engine spec** for keystone co-optimization and the threat split (`docs/engine-spec.md`).
2. **126 champion kits** filled from Tencent CN 7.3 tooltips (`pipeline/parse_cn_abilities.py`).
3. **Keystone by fight windows** (2s/5s/10s) instead of a template; Ice Overlord gated on hard CC; close-call shown to the player.
4. **Rule engine kept as default**; the rule-free math engine (`optimize/itemSearch.ts`, `mathBuild.ts`) kept opt-in. It scored 3/21 items and 0/3 keystones against your games, versus 10/21 and 1/3 for the rule engine, so it lost the bake-off.
5. **16 verified Global 7.3 kits** from your screenshots (`global_verified_kits.json`), with per-rank scaling and max-HP-percent damage supported.
6. **Observed-builds dataset and agreement test.** Measured keystones from your games win for the Standard build (Gnar Fleet, Volibear Conqueror, Jax Grasp, plus K'Sante, Wukong, Sion, Vladimir). The window ranking is still shown.
7. **Kit rules:** AP items blocked when the verified kit AP share is under 15% (Volibear), Juggernauts may buy Serylda's Grudge, form-only CC is conditional for Ice Overlord.
8. **Damage parser v2:** sequential instances, recasts, per-rank tables (8 extra instances, 27 rank tables, Ahri R x3). Honest finding: only 120 of 473 tooltips have multiple instances and most are conditional.
9. **Duel model** (`calc/duel.ts`) and **counter audit** (`docs/counter-audit.md`). Finding: `matchups_wr.json` is Heuristic rule output, not observed win rates, and the duel model does not predict CN win rates (Spearman -0.08 to +0.27).
10. **Five more observed games** with enemy teams and results (n = 10 games total).
11. **Consolidation:** HANDOFF "Current state", memory files, review brief (`docs/ai-review-brief.md`) and AI team plan (`docs/ai-team-plan.md`).
- Pushed to `main` through `4f79a79`. Local only: `e878cfd` (review brief and team plan) and this file.
- Health: 90 Vitest tests, lint clean, build green.

## Independent review result (FreeBuff, 2026-12-05)
Scored against the plan's trial method: it reproduced the gate, quoted file and line, and marked unverified items. I verified in code: shield double-count (`keystoneWindows.ts:214`), burn double-count (`:112` vs `evaluateBuild.ts:468`), dead champion IDs (`khazix`, `kaisa`, `kayn`), fake-precise `winRateDelta`, CI without lint, even rank spreading. Not verified yet: attack-rate formula, crit modifiers, Overgrowth, parser audit reproducibility. **Not fixed yet.**

## What is known vs unknown
| Area | Status |
|---|---|
| Build engine, keystone windows | Working, tested, but has two double-count bugs (above) |
| Observed-data agreement | n = 10 games; keystone agreement is by construction, so it proves wiring only |
| Counter and duel model | Unvalidated; no measured matchup source yet |
| Enemy threat | Still a fixed 2,800 / clamped formula |
| Privacy | Personal match log and 2 screenshots remain in public git history (rewrite needs your explicit yes) |
| Open-source program | Project does not meet the criteria today |

## Using this to assign models (evidence from this project, not benchmarks)
| Need | Best fit so far | Why |
|---|---|---|
| Multi-file edits with tests, parsers, refactors, docs upkeep | Claude (single writer on `main`) | Did the refactor with an unchanged golden snapshot, the parser, duel model and 90-test gate |
| Independent code review | FreeBuff, then Gemini in Anti-Gravity | FreeBuff found real bugs I had written; a different model than the author is a project rule |
| Formula specs (CC/range duel, threat split) | GPT Astras (untested here) | Run the review brief on it first and score it as in the team plan |
| UI and visual checks | Gemini/Anti-Gravity (untested here) | Unverified; trial before assigning |
Caveat: I have no direct evidence about GPT Astras or Gemini Neon, and FreeBuff has one trial run. Treat the table as a hypothesis to test.

## Suggested next steps
1. Fix M1/M2 (double counts) with tests and a stated-reason golden update.
2. Generate champion ID sets from `champions.json` and fail CI on unknown IDs.
3. Rename `winRateDelta` to a rule score; add lint to CI.
4. Fetch Tencent `hero_rank_list_v2` for a Measured matchup baseline.
5. Decide on the git-history rewrite, and on a license.
