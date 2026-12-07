# Independent review brief (paste into any AI, or load as a file)

You are an independent reviewer (the "Proofreader" role in `CLAUDE.md`). You did not write this code. Do not edit anything: report findings only. Repo: https://github.com/WirakanMatt/wildrift-data-engine (public, branch `main`). If you cannot open the repo, say so and ask for the files you need instead of guessing.

## What the project is
A Wild Rift (mobile League of Legends) build and draft calculator. A Python pipeline (`/pipeline`) pulls public Tencent CN data (champions, items, runes, ranked rates) and merges it with hand-verified Global 7.3 kits. A TypeScript engine (`/app/src/engine`, pure math, no React) computes builds, keystone choice, and head-to-head duels. A React UI (`/app/src/components`) shows the result.

## Rules the project lives by
- Evidence Ladder: every number is Measured (observed data with source and date), Modeled (deterministic math from verified stats) or Heuristic (a labeled rule). Unsourced numbers must never be shown as Measured.
- No APK, client binaries or memory extraction. No scraping wrchina.gg. Data comes from public Tencent endpoints, official patch notes and Practice Tool checks.
- Every math or shop-rule change needs a Vitest test in `app/src/engine/calculator.test.ts`. Gate: `cd app && npm test && npm run lint && npm run build`.

## Current state (2026-12-05, `main` @ `4f79a79`)
- Default engine is rule-guided. A rule-free math engine exists (`optimize/mathBuild.ts`, `engine: "math"`) and agrees with observed builds less than the rule engine.
- Keystones come from 2s/5s/10s fight-window math (`calc/keystoneWindows.ts`); keystones seen in observed games override it for the Standard build.
- Data: 16 champions have verified Global 7.3 kits; 126 kits are parsed from CN tooltips (`pipeline/parse_cn_abilities.py`); 10 observed GM/Challenger games (`app/src/engine/data/observed_builds_global73.json`).
- Duel model (`calc/duel.ts`) is first-order only: no CC, range, mobility or peel.

## Known weaknesses (verify, challenge, extend)
1. Enemy burst is a fixed 2,800 in `draftEvaluator.ts`; the real enemy damage split is unused.
2. `matchups_wr.json` is Heuristic (subclass rules), not observed win rates. The counter rules and the duel model are unvalidated against data.
3. The parser misses implicit multi-hit abilities (verified kits show Renekton E, Ambessa E and Ornn R at 2x the parsed value).
4. The item scorer (`optimize/scoring.ts`) uses hand bonuses and still prefers Divine Sunderer and Black Cleaver for Volibear over his observed items.
5. Only 10 observed games exist, so agreement tests have little power.
6. Git history of a public repo still contains a removed personal match log and screenshots (commits `b1208dc`, `c9e2b84`).
7. `calculator.test.ts` is one very large file; there are no component tests; CI does not run lint.

## What to do
Review in this order and spend most effort on 1 to 3:
1. **Math correctness:** read `app/src/engine/calc/` and `optimize/`. Look for wrong formulas (armor/MR reduction, penetration order, attack speed cap 3.0, crit 2.0, ability ranks with ult at levels 5/9/13), double counting, units mistakes (CN stats are fixed-point x10,000) and division by zero or NaN paths.
2. **Model validity:** is the duel model and the window scoring defensible? What is the cheapest data or test that would falsify them? Which assumptions would you change first?
3. **Data and pipeline:** `pipeline/*.py` and the JSON in `app/public/api/latest/`. Look for parsing errors, stale or inconsistent IDs, and silent overwrites of hand-calibrated data (`overrides.json`, `kitPassive`).
4. **Policy and privacy:** anything that breaks the rules above or leaks private data.
5. **Upgrades:** rank the five highest-value improvements by (impact on player trust) / (effort).

## Output format
A table with columns: ID, severity (critical / important / minor), file:line, what is wrong, evidence (quote the code or number), suggested fix. Then a short ranked upgrade list. Mark every claim you could not verify as "unverified". Do not invent file contents or game numbers; if you do not know a Wild Rift value, say so.
