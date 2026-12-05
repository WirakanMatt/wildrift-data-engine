# HANDOFF

Living status file. Update at the end of every slice.

## Current state (read this first; updated 2026-12-05, `main` @ `5d49a78`, pushed)
- Gates: `cd app && npm test && npm run lint && npm run build` all green (111 tests + 2 expected-fail owner cases). Golden snapshot: `npx vitest run src/engine/engine.golden.test.ts -u` (state the reason in the commit).
- Default engine is the rule-guided optimizer. The rule-free `engine: "math"` is opt-in only. Enchanters stay on templates.
- Evidence: Measured = `meta_ranks.json`, `global_verified_kits.json` (16 champions), `observed_builds_global73.json` (10 games, aggregated, no player data). Modeled = window math and the duel model. Heuristic = `matchups_wr.json`, presets, counter rules.
- **Redesign in progress (2026-12-05):** see `docs/reevaluation-2026-12-05.md`. Phase 0 fixed: Trinity/Iceborn/Essence Reaver spellblade damage type (physical); self-shield counted once in keystone durability; repeat casts counted as whole casts averaged over the 1.5s opener (no fractional casts; triggered `*_passive` abilities do not repeat); Practice Tool verifier no longer passes a predicted 0 against a non-zero hit. 94 tests + 2 expected-fail owner cases (`docs/owner-failing-cases.md`). Golden updated: 53 builds changed keystone (now spread over Lethal Tempo 21, Electrocute 13, Ice Overlord 7, Phase Rush 6, others) and **52 builds changed item lists** (41 different items, 11 reordered; e.g. Cho'Gath swaps Iceborn for Dusk and Dawn). An earlier note here said "0 item lists changed": that was wrong. Known and NOT fixed (found by Codex + Antigravity review): DoT counted in both opening combo and per-second term (`evaluateBuild.ts:~478`, `keystoneWindows.ts`); spellblade/drain healing in both EHP and window healing; Iceborn (bonus armor ratio) and Essence Reaver (crit term) scalings dropped; Phase Rush haste is unconditional; observed zero ignored by the verifier; base attack speed 0.658 on 141 champions; 32 item stat conflicts vs live CN (Trinity AD fixed to 36, owner-confirmed; its HP 333 and haste 15 still unconfirmed); Jax passive every 3rd attack. Next: owner Practice Tool fixtures (Jax + Trinity), then event simulator behind the old API, then item scorer and rune rebuild.
- **Fight simulator v1 built (phase A):** `app/src/engine/calc/fightSim.ts` (`runFight`, `simulateDuel`), 12 tests, contract in `docs/calculation-contract.md`. Not yet wired into Quick Pick or the optimizer (`duel.ts` and the window math still drive builds). Timing constants are Estimated. Codex's simulator spec run stalled for 1.5h and was stopped; the design was done by Claude, so this slice skipped the Brains step and relies on both reviewers.
- **Review round 2 (2026-12-05):** fixed: `items_full.json` (both copies) still had Trinity AD 30 and `statikk_shiv` without move speed, so CI (`fetch_cn.py` rebuilds `items.json` from it) would have reverted the owner-confirmed 36 AD and failed tests; added a test that `items.json` stats equal `items_full.json`. Repeat casts skip abilities whose base cooldown is under 2s (Shyvana R, Teemo R: charge/resource gated, Estimated); this moved 22 golden keystones (Shyvana, Akali, Singed back to Lethal Tempo), 0 item lists. Simulator: one keystone-stack state per fighter, spellblade-style procs need a cast and re-arm (1.5s internal cooldown), zero-HP resolves at t=0, truncation is reported. NOT fixed (from Codex simulator review, to verify/fix next): on-hit effects counted in both autos and procBurst; current/missing-HP damage frozen before the fight; multi-second ultimates (Renekton R) land as one hit; ability shields (Ambessa W) protect before the cast; item DoT/drain durations and drain healing; ability vamp healing normal autos; level 1-2 skill allocation. Also known: `optimizeSingleBuild.ts` hardcodes Eclipse -> Death's Dance -> Sterak's/Serylda's for Ambessa vs Garen (Heuristic, unverified); `legality.ts` has a dead `Diver`/mortal_reminder branch; Trinity HP 250 vs CN 333 and haste 25 vs 15 unconfirmed; 43 items still differ from `cnLiveStats`. Multi-AI is now manual: `docs/ai-prompts.md`.
- **Phase B started (2026-12-05):** `optimize/duelRanking.ts` (`rankBuildsVsEnemy`) ranks the starter builds by a simulated 1v1 against the real enemy's build at level 9 / 2 items and level 13 / 4 items, abstains ("close call") under a 0.15 margin; Quick Pick shows it as a "Duel check" (Modeled, lists what is not modeled). It does NOT yet choose the recommended items or runes: it only checks them. Also fixed: on-hit damage no longer counted twice in the simulator's proc burst; levels under 5 flagged as unsupported. 117 tests. Next: let the optimizer pick items by this simulation (item search against the real enemy), team threat as sources, early-game scenario, gold-aware comparison.
- Open work, in priority order: (1) Measured matchup baseline from Tencent `hero_rank_list_v2` (public; send `Referer: https://lolm.qq.com/`; never scrape wrchina.gg); (2) real enemy damage split instead of fixed 2,800 incoming; (3) CC/range/mobility in the duel; (4) implicit multi-hit abilities (verified kits are the answer key); (5) confirm items for the K'Sante, Wukong, Sion games; (6) Practice Tool checks.
- Standing rules: one writer per branch; work on `main`; push only when the owner asks; no history rewrite without an explicit "yes, rewrite history" after showing the commands; commits end with the Co-Authored-By trailer; screenshots and player names never enter the repo; pipeline Python runs from `pipeline/.venv` with `-I`.

## Baseline
- Commit `e637799` on `main` (Sprint 2: Quick Pick mobile home, Advanced Lab code-split, PWA).
- Patch target: `7.3g` (Global) / Tencent CN Diamond+ ranked data.
- Health at baseline: 60/60 Vitest tests, `oxlint` clean, `tsc -b && vite build` green (main chunk 476 kB, 147 kB gzip).
- CI (`.github/workflows`) runs the pipeline, `npm test` and `npm run build` daily and on push to `main`; it does **not** run `npm run lint`.

## Confirmed flaws (verified in code at baseline)
**Flaw 1: Conqueror / Ice Overlord monopoly.** `defaultRuneTemplate()` (now `optimize/runeTemplate.ts`) is called before item optimization (`optimize/optimizeSingleBuild.ts`, `optimize/hybridComparison.ts`), so runes are chosen first. Fix: co-optimize keystone + 3-item core over 3 combat windows (2s / 5s / 10s) with ramp curves, burst-only uptime for Ice Overlord, and reactive minor runes.

**Flaw 2: Static enemy burst.** `incomingBurst` is hardcoded `2800` (`draftEvaluator.ts` ~L626) or a formula of engage + mobility clamped 2500–4800 (~L740). Fix: split Lane Phase Threat (from the actual enemy laner: poke vs all-in, true damage, anti-heal) from Mid/Late Team Threat (physical/magic/true split, burst vs sustained).

**Flaw 3: Ability kits and Patch 7.3 rules drift.**
- ~~126 of 144 champions have empty ability arrays~~ Filled from CN 7.3 tooltips by `pipeline/parse_cn_abilities.py` (431/470 abilities; first damage instance only). See `docs/reliability-audit.md` section 3.
- Attack speed cap is `2.5` (`calc/aggregateStats.ts:371`, `calc/levelTable.ts:19`); Patch 7.3 is `3.0`.
- Benchmark Arena "1-Item" / "2-Item Burst" columns pass the **whole** `preset.build` (`BenchmarkArenaPanel.tsx` ~L92–93) instead of slicing the inventory.
- ~~Spells all fire at Level 1 and cap at rank index 3~~ (replaced by the Estimated rank model above).
- **Base crit (corrected):** the engine already uses `BASE_CRIT_MULTIPLIER = 2.0` (`calc/combatConstants.ts:3`). The `1.75` in `pipeline/overrides.json:5` is copied into `meta.json` by `fetch_cn.py` but nothing reads it, so it is a stale label, not a math bug. Update it to `2.0` for consistency.

**Flaw 4: Legal/policy guardrail (standing rule).** Never decompile, extract, or import Wild Rift client code, APK, or memory.

## Other risks found in review
- Largest files after the split: `optimize/idSets.ts` (1,073 lines, ID data sets), `calc/evaluateBuild.ts` (727), `optimize/optimizeSingleBuild.ts` (738), `optimize/scoring.ts` (788). `calculator.test.ts` is still one 4,318-line file.
- Thin test coverage: 3 test files, no component tests (`QuickPick` untested).
- `BenchmarkArenaPanel.tsx` is dense one-line JSX with inline styles.
- Git history still contains the removed personal `match_log.json` and 12 match screenshots (commits `b1208dc`, `c9e2b84`, removed in `021a73d`). The repo is public. History rewrite is **not** done and needs explicit owner approval.
- CN data is a third party's public endpoint; its terms are not Riot's. Keep attribution honest.

## Roadmap
1. **Docs (done):** `CLAUDE.md`, `README.md`, `HANDOFF.md`, `PROJECT_CONTEXT.md`, `docs/bakeoff/`.
2. **Split `optimizer.ts` and `calculator.ts` (done):** mechanical move into `app/src/engine/calc/` (18 modules) and `app/src/engine/optimize/` (13 modules). `calculator.ts` and `optimizer.ts` are now barrels with the same public exports, so no importer changed. `engine.golden.test.ts` snapshots engine output for all 144 champions (`__golden__/engine.golden.json`) and was unchanged by the split. Any later change that moves the snapshot must update it in the same commit with a stated reason.
3. **Patch 7.3 rules slice (done):**
   - Attack speed cap `2.5 -> 3.0` (`MAX_ATTACK_SPEED` in `calc/combatConstants.ts`); base crit `2.0` and `maxAttackSpeed: 3.0` now in `overrides.json` and `meta.json`. Both values match secondary reports of the Patch 7.3 notes; the official notes page was not confirmed directly.
   - Benchmark Arena 1-item / 2-item burst columns now evaluate only the first 1 / 2 non-boot items (`engine/benchmarkSlice.ts`).
   - Ability unlock/rank model (`calc/abilityRanks.ts`): ultimate unlocks at level 5 and ranks at 9 and 13; basic abilities get `ceil((level - ultRank) / 3)` ranks, max 4. **These constants are Estimated, not verified** against Patch 7.3 or the game. Confirm in the Practice Tool, then adjust in that one file.
   - Golden snapshot updated for this slice: all 144 champions changed in some field, 35 of 1,152 starter builds got a different item list, no keystone changed, median `comboBurst` change 0% (range about -10% to +12%).
4. **Flaw 1 keystone co-optimizer (keystone part done) and Flaw 2 threat split (open).** Spec: `docs/engine-spec.md`. Audit: `docs/reliability-audit.md`.
   - Done: keystone chosen by 2s/5s/10s window math (`calc/keystoneWindows.ts`, `optimize/keystoneCoOpt.ts`), kept on the template inside a 2% close-call margin; Ice Overlord gated on `hardCC`; Enchanters keep the template; Legend Haste/Alacrity locked in minor tuning.
   - Tests: window maths, Ice gate, Enchanter skip, close-call contract, roster anti-monopoly (no keystone > 50%, no Ice on damage archetypes, Ice <= 35% of fighters). Old template keystone pins (Smolder, Jayce, wave-1 fighters) were Heuristic and now use the "within margin of window top" contract.
   - **Not done:** item re-optimization around the keystone. It was tried and removed because it pulled bruisers into full-tank builds and broke the boots rules. Re-enable only after item scoring moves from `scoring.ts` bonuses to window scores.
   - **Needs ground truth:** all tanks pick Ice; Lethal Tempo on 28/29 marksmen; Darius ranks Conqueror below Comet (passive not modeled). All timing constants are Estimated.
   - Golden snapshot updated: 574 of 1,221 snapshotted builds changed keystone; 3 changed items (Ice resists now gated on hard CC in `aggregateStats`, which the rule optimizer reads).
   - Next: measured "observed builds" dataset and an agreement test, then window-scored item search, then Flaw 2.
5. **Rule-guided engine, verified kits, observed-builds baseline (done, 2026-12-05).**
   - Owner decision: keep the rule engine as default, with game-knowledge rules per champion function; keep the rule-free engine as an experiment (`generateStarterBuilds(..., { engine: "math" })`, `optimize/itemSearch.ts`, `optimize/mathBuild.ts`). It ran in about 60 ms per champion (4 builds) but matched observed builds worse: 3 of 21 items and 0 of 3 keystones, against 10 of 21 and 1 of 3 for the rule engine.
   - Why the math engine loses (fix these before trying it again): (a) the CN parser reads only the first damage instance, and about 120 tooltips have more (Ahri Q return, W fox-fires, R recasts), so ability damage is undercounted and auto-attack items win; (b) durability is overvalued (Gargoyle Stoneplate, Force of Nature, Amaranth's Twinguard each roughly double 10s durability), so fighters drift to full tank.
   - Measured: `pipeline/global_verified_kits.json` (16 champions) from the owner's Global 7.3 screenshots, applied by `pipeline/apply_global_verified.py` (`source: "global-7.3-ingame"`). CN 7.3 differs from Global in places, e.g. Gwen Q cooldown 6.5/5.5/4.5/3.5 on Global. Engine support: `Ability.scalingByRank`, `targetMaxHPPer100AD/BonusAD/AP`.
   - Measured: keystones do not fix the minor rune page (owner games: Grasp with Brutal / Last Stand / Legend: Haste). `pageForKeystone` keeps the current page, so every keystone is ranked on the same minors.
   - Kit rule (Heuristic): `hardCCSlots` / `conditionalCCSlots` parsed from CN tooltips ("if" clauses and minion-only CC excluded). Ice Overlord counts in 2s/5s trades only with a reliable basic-ability CC; ultimate-only or conditional CC counts only in the 10s fight. Effect: fighters on Ice 13 -> 10 of 35 (Sett, Camille, Ambessa off).
   - Item sustain (vamp) now adds healing to window durability.
   - Quick Pick shows a "Close call" line when the runner-up keystone is within 2%.
   - Agreement test: `data/observed_builds_global73.json` (aggregated, no player data) with a floor of 10/21 items and 1/3 keystones. Raise the floor when the model improves.
   - Golden snapshot updated: 245 of 1,221 builds changed keystone, 25 changed items (same-minor-page keystone ranking, CC rule, verified kits).
   - Next: per-champion rule fixes where observed builds disagree (Volibear builds AP in the engine but AD bruiser in the GM game; Gnar picks Ice over Fleet; Jax picks Lethal Tempo over Grasp); parse multi-instance damage; a Practice Tool pass for ult unlock levels and keystone timings (none were in the screenshots).
6. **Observed-build fixes: Volibear, Gnar, Jax (done, 2026-12-05).**
   - Evidence Ladder in code: a keystone seen in observed GM/Challenger games (`engine/data/observed_builds_global73.json`, read by `calc/observedBuilds.ts`) is used for the Standard build (`keystoneEvidence: "Measured"`); the window ranking is still computed and shown. Other variants stay model-driven. Gnar Fleet, Volibear Conqueror, Jax Grasp.
   - Kit rule (Modeled): `calc/hybrid.ts` `verifiedKitApShare` computes the kit's AP share from verified 7.3 ratios. Below 15%, AP-category items are illegal (Volibear 5%, so no Dusk and Dawn / Riftmaker); hybrid status comes from the kit, not the hand list, when the kit is verified. The AD/AP comparison tool stays available for hand-listed hybrids as a what-if.
   - Kit rule (Heuristic): Juggernauts may buy percent armor pen (Serylda's Grudge, seen on GM Volibear); flat lethality stays blocked.
   - Kit rule (Heuristic): CC that exists only in a transformed form (form names read from the passive, e.g. Mega Gnar) is conditional for Ice Overlord.
   - Quick Pick shows "what high-elo players ran in N observed games" and the model's top keystone when they differ.
   - Agreement test: items stay predictive (floor 10/21; Volibear moved from AP to an AD bruiser build but still overlaps only on boots). Keystones now match 3/3 by construction (checks the wiring, not the model).
   - Golden snapshot: 7 builds changed keystone, 13 changed items (Gnar, Volibear, Jax, Darius).
   - Next: Volibear's GM items (Sundered Sky, Maw, Death's Dance, Serylda's, GA) lose to Divine Sunderer / Black Cleaver in `scoring.ts`; more observed games per champion would let item rules be tuned against data instead of one game.
7. **Damage parser and counter audit (done, 2026-12-05).**
   - Parser (`pipeline/parse_cn_abilities.py`): reads every damage instance per tooltip; keeps an extra instance only when it is a sequential part of the same cast (return trip, final strike, detonation), as an ability with `partOf` and the same cooldown. Excludes conditional, empowered, damage-over-time, other-target and min-max range text. Recast counts ("can be cast again N times") add hits. Ratios that change by rank now go to `scalingByRank` instead of a mean. Result: 8 extra instances (Ahri Q return, Ekko Q return, Graves Q, Pantheon E, Swain E, Fizz Q, Vel'Koz W, Xin Zhao W), 27 per-rank tables, Ahri R x3. Hand-verified kits never receive extras.
   - Honest size: only 120 of 473 tooltips have more than one damage instance and most are conditional, so this fixes less than the Ahri example suggested. The larger gap is hits the tooltip does not spell out: the verified kits show Renekton E, Ambessa E and Ornn R at exactly 2x the parsed value (two dashes/hits). `parse_cn_abilities.py --validate` lists all 73 comparisons; 25 match.
   - Duel model: `engine/calc/duel.ts` (Modeled; no CC, range, mobility or peel). Audit in `docs/counter-audit.md`.
   - **Finding:** `matchups_wr.json` is heuristic (subclass rules), not observed. No observed matchup data exists in the repo. Duel math agrees with the hand counter rules 54% (58% for damage classes, 49.9% Solo), and modeled lane strength has about zero correlation with observed Diamond+ win rate. Neither the rules nor the math is validated.
   - wrchina.gg is not used (license and robots.txt prohibit scraping; its stats come from Tencent). Ultimate levels 5/9/13 confirmed by the owner.
   - Golden: 14 builds changed keystone, 21 changed items (17 champions, from the new damage instances and per-rank ratios).
   - Next: (a) a permitted source of observed matchups or builds; (b) model CC, range and mobility in the duel, then re-run the audit; (c) parse implicit multi-hit abilities, using the verified kits as the answer key; (d) real enemy-team damage split instead of the fixed 2,800.
8. **Sprint 3 beta backlog:** fake-door Pro tab + waitlist, concierge calibration with `import_match_screenshots.py`, payload diet (minify JSON, drop duplicate `*_full.json`, split `matchups_wr.json` by lane).

## AI roles (provisional)
- **Brains:** decided by the Flaw 1 bake-off; challenger model attacks every spec.
- **Coder:** Claude Code (one writer per branch).
- **Proofreader:** Gemini, reviewing diffs against spec, patch notes, and tests.
- Business/class material (Lean Canvas, waitlist copy, outreach): ChatGPT.

## Workflow per slice
Spec in `docs/` -> challenger review -> implement on its own branch with Vitest tests -> independent proofreader reviews diff -> owner merges after `cd app && npm test && npm run lint && npm run build`.

## Slice 8: five more observed games with enemy teams (2026-12-05)
- Added 5 games (K'Sante Ice Overlord, Jax Grasp + Dusk and Dawn/Riftmaker/Terminus, Wukong Grasp, Sion Grasp, Vladimir Phase Rush + Cosmic Drive/Riftmaker/Bloodletter's) with enemy champions and result to `observed_builds_global73.json`. Keystone agreement test now covers 8 games, items 27.
- Sion, Vladimir and Wukong Standard builds now use the Measured keystone (golden updated).
- Item icon matching is unreliable below ~0.7, so items are listed only for Jax and Vladimir. Owner items for the other three games still need visual confirmation.
- Flaws: n = 5 is too small to validate counters or the duel model. Next: `hero_rank_list_v2` (Tencent, Referer `https://lolm.qq.com/`) for Measured aggregate win rates; real enemy damage split instead of fixed 2,800 incoming damage; CC/range in the duel.
