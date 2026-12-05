# Engine spec: keystone + 3-item core co-optimization (Flaw 1) and threat split (Flaw 2)

Status: **draft for implementation**, merged from the Claude, ChatGPT, and Gemini bake-off answers (see `docs/bakeoff/`). Nothing here is implemented yet.

Evidence labels used throughout: **Measured** (sourced, dated), **Modeled** (deterministic math from stated inputs), **Heuristic** (design opinion, shown qualitatively), **Estimated** (placeholder to verify), **Unverified** (existence or meaning not confirmed).

Legal guardrail: parameters come only from official patch notes, the public Tencent CN rune/hero endpoints already in the pipeline, and Practice Tool measurement. Never from the client, APK, or memory.

## 1. Problem (confirmed in code)

- `defaultRuneTemplate()` (`app/src/engine/optimize/runeTemplate.ts`) picks the keystone before items are optimized (`optimizeSingleBuild.ts`, `hybridComparison.ts`).
- `evaluateBuild` takes one `build.keystoneStacks` snapshot, so Conqueror is credited at near-full stacks in every fight.
- Ice Overlord adds `35 + 75% of bonus resists` permanently whenever stacks > 0 (`calc/aggregateStats.ts`), with no 2.5s window and no 20s cooldown.
- `ThreatProfile.incomingBurst` is a single number (Flaw 2, section 8).

## 2. Architecture decision

Keep `evaluateBuild` unchanged as the snapshot evaluator. Add a wrapper, `evaluateWindows`, that builds a **synthetic per-window `Rune`** from a keystone time model and calls `evaluateBuild` for each window (Claude's design). A flag keeps the old behavior until the new path is proven:

- `BuildConfig.keystoneMode?: "snapshot" | "timeModel"`, default `"snapshot"`.
- In `"snapshot"` mode every output must stay byte-identical to the current golden snapshot (`engine/__golden__/engine.golden.json`).

Rejected: a full event-queue fight simulator (ChatGPT). It is the most realistic model but needs its own damage model and a fight-script registry, which breaks the "no rewrite of `evaluateBuild`" constraint. It stays on the list as a later validation tool for the 2s/5s/10s windows.

Types (types only; `TargetDummy` is the real target type in this repo):

```ts
type EvidenceLabel = "Measured" | "Modeled" | "Heuristic" | "Estimated" | "Unverified";
type WindowSec = 2 | 5 | 10;

interface Labeled<T> { value: T; label: EvidenceLabel; source?: string; verified?: boolean }

interface FightContext {
  windowSec: WindowSec;
  isMelee: boolean;
  hitRate: number;                 // champion hits per second after contact
  firstContactSec: number;         // t0, default 0.5 (Heuristic)
  incomingCumulative: [number, number, number]; // fraction of enemy damage landed by 2/5/10s
}

interface ResistPhase { startSec: number; endSec: number; flat: number; pctOfBonus: number }

interface WindowEffect {
  avgAdaptiveAD: number; avgAdaptiveAP: number; avgAttackSpeedPct: number;
  avgDamageAmp: number; avgOmnivamp: number;
  lumpDamage: number; damageType?: DamageType;
  healTotal: number; shieldTotal: number;
  resistSchedule?: ResistPhase[];
  msUtility: number;               // dimensionless 0..1
  goldEquivalent: number;          // capped where used
}

interface KeystoneTimeModel {
  id: string;                      // matches Rune.id
  modelVersion: number;
  params: Record<string, Labeled<number>>;
  effectFor(ctx: FightContext, params: Record<string, number>): WindowEffect;
}

type KeystoneModelTable = Record<string, KeystoneTimeModel>;

interface WindowedEvaluation {
  perWindow: Record<WindowSec, EvaluationResult>;
  components: Record<WindowSec, { D: number; E: number; H: number; U: number }>;
  score: number;
  closeCall?: { runnerUpId: string; margin: number };
  evidence: Array<{ param: string; label: EvidenceLabel }>;
}

declare function evaluateWindows(
  champion: Champion, level: number, build: BuildConfig,
  allItems: Item[], allRunes: Rune[], target: TargetDummy,
  threat: ThreatProfile | undefined,
  opts: { models: KeystoneModelTable; archetypeWeights: ArchetypeWeights; reference?: ReferenceBuild }
): WindowedEvaluation;
```

## 3. Keystone time models

The 13 keystones in `runes.json` are: Conqueror, Lethal Tempo, Fleet Footwork, Empowerment, Electrocute, Dark Harvest, First Strike, Arcane Comet, Aery, Phase Rush, Grasp of the Undying, Ice Overlord, Guardian. Glacial Augment, Aftershock, Kraken Slayer and Hail of Blades named in one answer are **not** in this data and must not be modeled until confirmed.

Constants below come from the repo's Tencent tooltip snapshot (`cnDetailInfo`, **undated**, so `Estimated` for 7.3g until matched to the patch notes or a Practice Tool check). Keep the original Chinese text next to each parsed value.

| Keystone | Mechanic (from CN snapshot) | Window behavior (Modeled) |
| :--- | :--- | :--- |
| **Conqueror** | Each distinct champion-hit attack or cast: +1 stack, max 6, 6s duration. Per stack 3-5 bonus AD or 5-8 AP. At max: omnivamp 9% melee / 5% ranged. | Ramp then plateau: `s(t) = min(6, g * hitRate * (t - t0))`. Average stacks per window from the triangle-plus-plateau area. Max-stack omnivamp counts only for the time spent at max. |
| **Lethal Tempo** | Basic hits on champions: +6% AS per stack (4.8% ranged), max 6, 6s. At max, each hit fires an adaptive bullet (melee 9-30, ranged 6-20, +0.5% / 0.33% per 1% bonus AS). | Attack-count ramp (own AS bonus included, iterate twice). Weak at 2s, best at 10s. Whether the bullet fires on the sixth hit: Unverified. |
| **Ice Overlord** | On immobilizing an enemy champion: 3s slow zone (+1.5s linger); self `35 + 75% bonus resists` for 2.5s; delayed burst `15-100 + 5% bonus HP` magic damage near the wearer; 20s cooldown. | Resist **schedule**, not a permanent stat: active interval `[t_trig, t_trig + 2.5]`. At most one activation in any 10s window. Requires hard CC (section 6). |
| **First Strike** | If you open the fight, or hit within 0.25s of it starting: +10 gold and 3s of +7% true damage; then bonus gold from the extra damage (melee 60%, ranged 45%). A missed opener starts a 10s lockout. Cooldown 20-13s. | `1 + 0.07 * min(3, W - t0) / W` damage multiplier on eligible damage, scaled by an opener-reliability factor (Heuristic). Gold shown separately, capped at 3% of score. |
| **Grasp of the Undying** | Every 3s in combat, the next basic hit on a champion: +3% max HP magic damage, heal 1.3% max HP, permanent +8 max HP; effect reduced 60% for ranged. | `n = 1 + floor((W - t0) / 3)` procs, plus a lane-sustain term shown qualitatively. |
| **Fleet Footwork** | Movement, attacks and casts build energy to 100; next attack gets +40% AS, heals `15-110 + 15% bonus AD + 10% AP`, +20% move speed for 1s (minions: 35% melee / 15% ranged of the heal). | Charge rate per source is **Unverified**; use an assumed time-to-charge until measured. Heal goes in H, move speed in U. |
| **Electrocute** | Three attacks or abilities hitting the same champion within 3s: `60-210 + 10% bonus AD + 5% AP` adaptive; cooldown 20-13s. | One proc per window if the third distinct hit lands before the window ends (peaks at 2s, still at most one at 10s because the cooldown exceeds 10s). |
| **Empowerment** | Three consecutive basic hits on the same champion: `40-165` adaptive and +8% damage until out of combat; 4s cooldown. | Proc at the third hit, then the amp applies to the rest of the window. |
| **Dark Harvest** | Damaging a champion under 50% HP: `35 + 11 * souls + 10% bonus AD + 5% AP`; 20s cooldown (1s after a kill). | Counts only if cumulative damage crosses the 50% threshold inside the window. |
| **Arcane Comet** | Ability damage on a champion summons a comet: `15-100 + 2 * hits + 10% bonus AD + 5% AP`; cooldown 16-8s. | One proc at 2s and 5s; a second at 10s only with enough ability haste. |
| **Aery** | Attacks and abilities send Aery: damage `15-70` or a shield `20-100`, both `+10% bonus AD + 5% AP`; she must return before the next send. | Per-window sends from the cast/attack rate; enable only after the event contract is verified. |
| **Phase Rush** | Three hits in 4s: move speed (melee 40-60%, ranged 20-35%) for 3s, base-ability haste +10 and 20% cooldown cut; cooldown 21-7s. | Utility term U. |
| **Guardian** | Protects allies within 350 range for 2.5s; when you or the ally take more than a threshold, both get a shield for 1.5s; cooldown 55-25s. | Enchanter/tank utility only; needs an ally-damage assumption. |

Ice Overlord durability uses Gemini's harmonic blend so a short shield is not averaged into a permanent stat:

```
EHP_eff(W) = ( w_act(W) / EHP_active  +  (1 - w_act(W)) / EHP_base )^-1
```
`w_act` = share of incoming damage that lands inside the 2.5s shield. Start from `F(end) - F(start)` of the cumulative-incoming table below (Heuristic).

## 4. Fight context and window scoring

Cumulative share of the enemy's damage landed by each window end (Heuristic, replace with Practice Tool bot-fight timing):

| Enemy composition | 2s | 5s | 10s |
| :--- | :--- | :--- | :--- |
| DiveAssassin | 0.55 | 0.85 | 1.0 |
| Balanced | 0.40 | 0.75 | 1.0 |
| HeavyFrontline | 0.30 | 0.65 | 1.0 |
| PokeKite | 0.35 | 0.70 | 1.0 |

Per window `w`, four components, each as a ratio to a cached **reference build** for the same champion and level (a fixed starter core with the null keystone): **D** damage dealt (via `evaluateBuild` with the window rune), **E** survival margin (diminishing above 2.0: `2 + 0.5 * (E - 2)`), **H** healing and shielding, **U** utility (slows, move speed). Combine geometrically so no single component can dominate:

```
S = exp( sum_w  omega_w * sum_c  kappa_c * ln( X_wc / X0_wc ) )
```

Weights (Heuristic, frozen per release, shown qualitatively):

| Archetype | omega 2s / 5s / 10s | kappa D / E / H / U |
| :--- | :--- | :--- |
| Assassin | .50 / .35 / .15 | .65 / .20 / .05 / .10 |
| Mage | .35 / .40 / .25 | .60 / .20 / .05 / .15 |
| Fighter | .25 / .40 / .35 | .40 / .30 / .15 / .15 |
| Marksman | .15 / .35 / .50 | .70 / .15 / .05 / .10 |
| Tank | .20 / .30 / .50 | .15 / .50 / .10 / .25 |
| Enchanter | .20 / .40 / .40 | .15 / .20 / .25 / .40 |

Gold and lane-sustain terms enter only as an additive capped at 3% of `S`, never inside the window components, and default to off until verified.

## 5. Co-optimization algorithm

1. **Candidate keystones:** 3-4 per archetype by rule (melee/ranged, damage type, CC and dash tags), plus one **wildcard**: the best of a ~6-keystone shortlist under a one-evaluation prescore. Guard: the wildcard must win at least 5% of cases (a test), so the table cannot become a rule table again.
2. **Item pool:** prescore all legal items once, keystone-agnostic; keep the top 12 plus any item the threat flags (anti-heal, armor, MR).
3. **Core search per keystone:** beam search (width 3) over core slots 1-3 (stages 7/10/12), scored by `S` on all three windows. Cache keystone-independent `aggregateStats` by `sortedItemIds + level`; cache reference builds per champion and level.
4. **Scenarios:** score finalists under 3 threat variants (the actual threat plus two composition neighbors). `S_final = 0.7 * mean + 0.3 * worst`.
5. **Tie-break** when the top two differ by under 1%, in order: higher worst-case scenario score; lower dependence on Estimated parameters (re-score with each Estimated value perturbed 25% either way; the keystone whose score moves less wins); lower core gold cost; keystone id string order. If the winner flips under perturbation, return `closeCall` with the runner-up.
6. **No incumbent bonus** for Conqueror or any default.
7. **Slots 4-6:** run today's greedy with the keystone fixed. After slot 6, re-score the runner-up on the final build; if it wins by more than 3%, flag it, do not switch.
8. **Compute:** estimate 3-4x on the first three stages, about 2.5x overall with caching (Estimated). Hard cap: stop at 6x baseline evaluations and return best-so-far with a flag. Gate rollout on a measured p95 under 4x baseline in a mobile browser. Run in a Web Worker if the benchmark demands it.

Integration: `generateStarterBuilds` gets an optional `{ coOpt?: boolean }`; when set it calls `coOptimizeCore` before `defaultRuneTemplate`, and `options.runeOverride` (already present) carries the result.

## 6. Data gaps to close first

- **No hard-CC flag.** `champions.json` has `rawSkills` (Chinese skill text) but no `hasHardCC`. Derive a conservative flag from `rawSkills`, label it Heuristic, and review the 144 results by hand. Ice Overlord is disabled for any champion without it.
- **No per-champion hit rate, combo duration, or hit count.** Derive from existing `abilities`, `analyzeChampionKit` and attack speed; cap per archetype.
- **Patch date of the CN snapshot** is unknown. Record the `cnStatDate` next to every parsed rune value.

## 7. Reactive minor runes

Order: keystone, then items, then minors. A minor slot may only change among the options in its own row as the existing validator defines them; the reactive pass never changes tree, row structure, or keystone. One coordinate-descent pass: for each minor slot, score each in-slot alternative with `evaluateWindows` holding the others fixed, then run the existing page validator. If validation fails, discard the reactive page and keep the template page. Signals act only through `S` (never as hardcoded overrides): damage-type share above 0.6 raises the matching resist option; items already giving enough ability haste lower haste options; `hasPercentHpShred` or `hasHeavyHealing` shift value to relevant options if the slot has one; `laneState: "Countered"` raises early-trade and sustain options.

## 8. Flaw 2: threat split

Replace the single `incomingBurst` with two profiles built from fields `ThreatProfile` already has:

- **Lane threat** (from `enemyLaner`, `laneState`, `matchupEdge`): poke versus all-in, true damage, anti-heal. Used by Quick Pick and the first two core slots.
- **Team threat** (from `physicalShare`, `magicShare`, `enemyComposition`, `hasPercentHpShred`, `hasHeavyHealing`): used for slots 3-6 and the Draft Advisor.

Keep `incomingBurst` as the legacy fallback so saved states still load. The cumulative-incoming table in section 4 is the first place the new profiles plug in.

## 9. Tests

Anti-monopoly (assert share ranges, never exact picks):
1. **Max share.** At level 15 under Balanced, no keystone is chosen for more than 55% of fighters or mages, or 60% of tanks; at least 3 keystones each cover at least 5% of the roster. Today's ~95% fails.
2. **Threat sensitivity.** Switching DiveAssassin to HeavyFrontline (and PokeKite) changes the keystone for at least 15% of tanks and 15% of fighters.
3. **Window ablation.** Weighting 100% on 10s versus 100% on 2s changes at least 10% of champions.
4. **Counterfactual.** With a test-only flag that restores the old behavior, the old share of the dominant keystone exceeds the new share by at least 20 points.
5. **Hard-CC gate.** A champion without CC gets 0 Ice Overlord resist delta; at a 10s window, Ice Overlord's durability gain is under 45% of the legacy permanent-stack gain.
6. **Crossovers.** With the same core, Ice Overlord beats Grasp on an immobilize-then-burst trace, Grasp beats Ice Overlord on a no-immobilize trade; Electrocute wins a burst-caster fixture and Lethal Tempo a sustained-attacker fixture.

Regression: `keystoneMode: "snapshot"` reproduces `engine.golden.json` byte-for-byte. Any intended golden change needs a changelog line in `HANDOFF.md`. Invariants: window scores are monotone in W for ramp keystones; Ice Overlord uptime never exceeds `2.5 / W`.

## 10. Failure modes

1. **Estimated parameters decide winners.** Mitigation: the perturbation tie-break and `closeCall`; publish a sensitivity report; replace values as they are measured.
2. **Hit-rate bias** makes ramp keystones win everywhere again. Mitigation: derive hit rate from each champion's abilities, cap per archetype, keep the counterfactual test.
3. **Tuning weights until tests pass.** Mitigation: weights frozen per release, tests assert ranges, golden diffs need review.
4. **Candidate table turns back into a rule table.** Mitigation: the wildcard-win test.
5. **Gold and lane terms over-valued** because they cost nothing in a fight. Mitigation: 3% cap, off by default.
6. **Double counting** between item passives and keystone effects (heals, on-hit procs). Mitigation: dedupe in the window-rune builder plus a golden test on a known pair.
7. **Data drift:** the CN snapshot is undated and may not equal Global 7.3g. Mitigation: store the date, flag conflicts, show Estimated in the UI.

## 11. First slice (target under 300 lines)

Conqueror and Ice Overlord only, 10 champions (5 tanks, 5 fighters), 3 threats (DiveAssassin, Balanced, HeavyFrontline) = 30 cases.

Files: `engine/keystoneTime.ts` (the two models), `engine/evaluateWindows.ts` (wrapper, two-phase resists, geometric score, reference cache), `engine/coOptSlice.ts` (compare the two keystones on a fixed core), plus tests in `calculator.test.ts`.

Pass only if all four hold:
1. The old engine picks one keystone in about 100% of the 30 cases; the slice picks each keystone in at least 6 and neither in more than 80%.
2. At least 2 of the 5 tanks change keystone between DiveAssassin and HeavyFrontline.
3. `"snapshot"` mode matches the golden snapshot exactly.
4. Slice evaluation costs under 3x current time for the same champions, measured.

If 1 or 2 fail, the time model is not moving the decision; revisit the weights and the incoming-damage table before adding keystones.

## 12. Open questions (measure or look up, do not guess)

- Does the Lethal Tempo bullet fire on the sixth hit, and does its attack speed bonus lift the cap? (Practice Tool.)
- Fleet Footwork charge rates and Ice Overlord's burst radius. (Practice Tool.)
- Which Global 7.3g note matches the CN snapshot values above, and what changed between 7.3 and 7.3g?
- Should enchanters use the co-optimizer or keep a fixed support template (few keystone candidates, healing and utility dominate)?
- Is a 2.5-4x optimizer cost acceptable on mobile, or should co-optimization run only on an explicit "Optimize" action?
- How should the UI present `closeCall` and the runner-up keystone? (Product decision.)

## Sources of this merge

Architecture, tests, tie-break and slice: the Claude answer. Constants, trigger rules and expiry details: the ChatGPT answer plus the repo's `runes.json` `cnDetailInfo`. Resist-window formula and the CC-gate requirement: the Gemini answer. Numbers from the other answers that conflicted with the repo's tooltip data (Grasp 4s and 3.5%, First Strike 8%, Electrocute coefficients, Fleet heal) were dropped.
