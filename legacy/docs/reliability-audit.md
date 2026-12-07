# Build reliability audit (Global 7.3)

Date: 2026-12-05. Scope: how far the "mathematically best build" output can be trusted, and what blocks it.
The owner states the CN 7.3 data matches Global 7.3; this audit treats Tencent CN 7.3 endpoint data as Global 7.3 on that basis.

## 1. How a build is chosen today

| Stage | File | Evidence level | Trust |
| :--- | :--- | :--- | :--- |
| Champion and item stats | `pipeline/parse_cn_*.py` -> `public/api/latest/*.json` | Measured (CN 7.3 endpoints) | High |
| Ability kits | `pipeline/parse_cn_abilities.py` (126 champions), `overrides.json` (hand-calibrated) | Measured for parsed numbers; parse rules are Modeled | Medium (see section 3) |
| Damage, EHP, DPS for a fixed build | `engine/calc/evaluateBuild.ts` | Modeled | Medium-high |
| Item selection | `engine/optimize/optimizeSingleBuild.ts` + `scoring.ts` | **Heuristic** (hand-tuned bonuses and per-champion rules); measured by the observed-builds agreement test | Low-medium |
| Keystone selection | `engine/optimize/keystoneCoOpt.ts` + `calc/keystoneWindows.ts` (new) | Modeled, with Estimated timing constants | Medium |
| Minor runes | template + `tuneMinorRunes` on a new tree only | Heuristic | Low |

The main reliability limit is item selection. `scoring.ts` contains many hand-tuned constants, for example fixed bonuses around +720 and penalties around -4500, plus per-champion branches. They encode expert opinion, not math. The calculator can evaluate any build correctly, but the search that picks one is steered by those rules.

## 2. What changed in this slice

- The keystone is now chosen by window math (2s / 5s / 10s fights, see `docs/engine-spec.md`). Before, it came from a fixed template applied before items were chosen.
- The template keystone is kept unless the window winner beats it by **2%** (`KEYSTONE_CLOSE_CALL_MARGIN`). This margin reflects the uncertainty of the Estimated timing constants.
- Items are **not** re-optimized around the new keystone. The first version did that, and it turned bruisers into full-tank Ice Overlord builds and broke the MR/armor boots rules. It was removed until item scoring is validated.
- Ice Overlord requires a hard CC in the kit (`champion.hardCC`, parsed from CN tooltips). Without one it is ineligible and grants no resists.
- Aery and Guardian are limited to Enchanters. Enchanters keep their template keystone, because ally shields, heals and peel are not modeled.
- Legend Haste and Legend Alacrity are never removed by the minor tuner, because haste uptime beyond 10s is not modeled.

### Keystone distribution (Standard build, published roster, 50% magic threat)

Before this slice, keystones came from the archetype template (HANDOFF Flaw 1: Conqueror / Ice Overlord monopoly). After:

| Archetype | Keystones chosen |
| :--- | :--- |
| ADFighter (35) | Conqueror 16, Lethal Tempo 16, Ice Overlord 3 |
| VanguardTank (21) | Ice Overlord 21 |
| ADAssassin (7) | Lethal Tempo 6, Conqueror 1 |
| APBruiser (12) | Conqueror 7, Lethal Tempo 4, Ice Overlord 1 |
| CritMarksman (29) | Lethal Tempo 28, Conqueror 1 |
| APMage (31) | First Strike 11, Electrocute 11, Conqueror 5, Empowerment 3, Lethal Tempo 1 |
| Enchanter (9) | Template kept: Aery 7, Guardian 1, Fleet 1 (not modeled) |

Overall: Lethal Tempo 55, Conqueror 30, Ice Overlord 25, First Strike 11, Electrocute 11, others 12. No keystone exceeds 50%. This bound is now a test.

### Results that need ground truth before anyone relies on them

1. **All 21 tanks take Ice Overlord.** Grasp's value from long trades, and Aftershock-style options, may be underrated.
2. **Lethal Tempo on 28/29 marksmen and 16/35 fighters.** This may be right for 7.3, but the per-stack values are not verified in the Practice Tool.
3. **Darius ranks Comet / First Strike / Lethal Tempo above Conqueror** on the window score. Conqueror is kept only by the 2% close-call rule. His passive bleed and Noxian Might are not modeled, so Conqueror's healing and true-damage value is understated.
4. **"Survive Lane" fighters (Jax, Irelia, Volibear) switch to Ice Overlord.** This is plausible from kit CC, but unconfirmed.

## 3. Ability kit data (CN 7.3 tooltips)

- 431 of 470 abilities were parsed (126 champions). Each is tagged `source: "cn-7.3-tooltip"` with `parseNotes`. Hand-calibrated kits in `overrides.json` are never overwritten.
- **Known parser limits:**
  - Only the **first damage instance** per rank is read, so multi-part abilities are undercounted.
  - The ratio is the mean across ranks.
  - Unnamed `%` ratios are assumed AP for magic damage and bonus AD for physical damage. These are flagged in `parseNotes`.
- **Hand kits that disagree with CN 7.3 tooltips** (the hand values win today; owner review needed): Mordekaiser Q, Gnar Q/E, Smolder, Renekton, Sylas Q, Ornn R, Jax R.

## 4. Estimated constants that drive results

All are in one file each, so a Practice Tool check is a one-line change.

| Constant | Value | File |
| :--- | :--- | :--- |
| Ultimate unlock / rank-up levels | 5 / 9 / 13 | `calc/abilityRanks.ts` |
| Combo length | 1.5s | `calc/keystoneWindows.ts` |
| Ice Overlord trigger / active time | 0.5s (tank, enchanter) or 1.5s / 2.5s | `calc/keystoneWindows.ts` |
| Grasp proc interval | 3s, first proc at 3s | `calc/keystoneWindows.ts` |
| First Strike window and reliability | 3s, 80% | `calc/keystoneWindows.ts` |
| Fleet recharge, Aery return | 6s, 2s | `calc/keystoneWindows.ts` |
| Comet cooldown | 16s -> 8s by level | `calc/keystoneWindows.ts` |
| Incoming damage curves | per enemy composition | `calc/keystoneWindows.ts` |
| Archetype window weights | spec section 4 | `calc/keystoneWindows.ts` |
| Close-call margin | 2% | `optimize/keystoneCoOpt.ts` |

## 5. Slice 2026-12-05: rule-free engine trial and observed builds

- A rule-free item and keystone search (`optimize/itemSearch.ts`, `optimize/mathBuild.ts`) was built and measured. It is fast (about 60 ms per champion) but agrees less with the owner's observed GM/Challenger builds than the rule engine:

  | Engine | Items matched | Keystones matched |
  | :--- | :--- | :--- |
  | Rule-guided (default) | 10 of 21 | 1 of 3 |
  | Rule-free (experimental) | 3 of 21 | 0 of 3 |

- Owner decision: the rule engine stays the default, improved with per-champion game rules; the rule-free engine stays opt-in until it beats the rule engine on the agreement test.
- Two model gaps explain the rule-free result: multi-instance ability damage is not parsed (about 120 tooltips), and durability items are overvalued in the window score.
- Ice Overlord now uses a kit rule from CN tooltips (reliable vs conditional or ultimate-only hard CC).
- 16 champion kits now use Global 7.3 in-game values (Measured, owner screenshots); they replace both CN values and old hand values.

- Follow-up the same day: observed keystones are now used directly for the Standard build (Measured beats Modeled), AP items are blocked for kits whose verified AP share is under 15%, Juggernauts may buy Serylda's Grudge, and form-only CC (Mega Gnar) is conditional for Ice Overlord. Item agreement stays 10 of 21; keystones match 3 of 3 by construction.

- Counter and matchup reliability is audited separately in `docs/counter-audit.md` (the matchup file is heuristic; duel math and rules agree only 54-58%).

## 6. Recommended next slices (in order)

1. **Validate against observed builds.**
   - Add a measured "what top players actually build" dataset per champion (CN Diamond+ public stats or owner-supplied Global data).
   - Add a test that reports agreement: keystone match rate and core-item overlap.
   - This is the only way to show the "best build" is reliable, not just consistent.
2. **Replace `scoring.ts` bonuses with window-score item search.** Score candidate 3-item cores with the same window model used for keystones, then re-enable item re-optimization around the keystone.
3. **Model the missing passives** that flip keystone picks: Darius bleed, Noxian Might, and other on-hit or stacking passives.
4. **Lift the parser's first-instance limit** for multi-hit abilities.
5. **Flaw 2 threat split**, still open from the roadmap.
