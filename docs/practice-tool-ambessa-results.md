# Ambessa Practice Tool results (2026-12-05)

Measured by the owner, Global 7.3, level 9, no items, ranks Q3 W3 E1 R2, dummy 10,000 HP (full), 100 armor, 100 MR. Predictions were committed first (`docs/practice-tool-ambessa.md`, commit 331fee2). The owner sent a list of numbers; the mapping below is Claude's reading of the order and is **unconfirmed** where marked.

| Reading | Owner | Prediction | Difference | Mapping |
|---|---|---|---|---|
| AD / HP / armor / MR | 90 / 1505 / 77 / 52 | 89.7 / 1505 / 74.7 / 50.1 | AD, HP match; armor +3%, MR +4% | clear |
| Basic attack | 48 | 44.8 | +7% | clear |
| Q (two numbers) | 432, 453 | 615 for the whole cast | if these are sweep + slam: 885, +44% | **unconfirmed** |
| W | 69, 84 | unenhanced 65, enhanced 97.5 | unenhanced +6%, enhanced -14% | **unconfirmed** which is which |
| E | 23, 45 | 40 for cast + recast together | if cast + recast: 68, +70% | **unconfirmed** |
| R (full-HP dummy) | 183 | 150 | +22% | clear |
| 15 basic attacks | 702 (about 46.8 each) | about 672 | +4% | **unconfirmed** |
| second 15-auto-sized number | 748 | | 6.5% above 702 | **unconfirmed** (after casting R?) |

## What the readings say, without changing any data yet
1. **The passive's armor penetration is real and acts on plain basic attacks.** The auto (48 vs 44.8) and the unenhanced W (69 vs 65) are both about 6-7% above a no-penetration prediction. Solving for it gives an effective armor penetration of about 12% (auto 12.5%, W 11.6%). The kit note says the passive is 10/20/30% armor penetration by ultimate rank; at rank 2 that would be 20% (auto about 50), so the numbers fit closer to the rank-1 value or to a different rule. **Not modeled** in the engine today.
2. **Q is far bigger than the engine says**, or the two numbers mean something else. The engine's Q is mostly a percentage of max HP (6% + 4% at rank 3 on a 10,000 HP dummy), and the dummy makes that term huge, so it is the most sensitive formula to check. Needs the sweep, the slam and any third hit confirmed separately.
3. **E is larger than the engine's** 80 raw at rank 1 (cast 23 raw about 46 + recast 45 raw about 90 = about 136 raw vs 80).
4. **R is 22% above** even after counting the penetration (about 158 expected with 10% pen), so something else adds to R, or R's missing-HP term counts from the dummy's real HP.
5. **Enhanced W is 14% below** the prediction (opposite direction to the others), so its base values are probably listed against the wrong rank or one number is for something else.
6. **Armor and MR are 3-4% above** the engine's growth formula. Small, but it shows up in every duel: the stat growth for Ambessa is not exact.

## What I need to turn this into fixes
- Confirm the order of the readings above (marked unconfirmed).
- For Q: the tooltip numbers shown in game at rank 3 (sweep and slam text), and whether the dummy shows one hit or two.
- For E: the tooltip numbers at rank 1.
- For R: whether the dummy was at full HP exactly and the tooltip text for missing HP.
- If the Practice Tool lets you change the dummy's armor, repeat the auto and W at 0 armor: the ratio shows the penetration directly without any guessing.

## Update: mapping confirmed by the owner
Q1 = 432 and Q1+Q2 = 453 (so the slam adds only 21); W unenhanced = 69 and enhanced = 84; E1 = 23 and E1+E2 = 45 (so the recast is 22); R = 183; the practice dummy cannot change armor or HP (100 armor halves physical damage, as modeled).

What the confirmed numbers say (all vs the 100-armor dummy):
- **Penetration is consistent on two independent readings:** auto 48 from raw 90 and unenhanced W 69 from raw 130 both imply the dummy's armor acts like about 88, i.e. about 12% penetration. That is not the 20% the kit note would give for ultimate rank 2.
- **Q total is below the engine**: 453 measured vs 615 predicted (-26%), the opposite direction to my first reading (which wrongly assumed 432 and 453 added up to 885). Q1 alone (432) is roughly a 7% max-HP sweep plus its base; the slam adds only 21, so either the slam's percent max HP does not apply to this target or the second hit did not land fully.
- **E total (45)** is 5% above 12%-penetration (42.7): small, possibly rounding or an extra bonus-AD term.
- **R (183)** is about 14% above what 12% penetration gives for 300 raw (160): an extra term of about 40 raw, roughly half of Ambessa's AD, is unexplained.
- **Enhanced W (84)** is below the engine's 97.5 or 102 (with penetration): the stored enhanced base values may be for a different rank or condition.

Tests: each of these is encoded as an expected-fail fixture in `calculator.test.ts` ("Practice Tool fixture: Ambessa ..."), so they flip when the data is fixed. No kit data was changed: the tooltip numbers are still needed to fix Q, E, R and W without fitting.

## Resolution (2026-12-05, after the owner sent the tooltips)
Owner confirmed: Q1 (432) is the sweep at the EDGE, Q2 (453) is the slam alone; the 933 and 706 combos contain no basic attack.
- **Q was at rank 4, not 3.** Rank 4 edge = 120 + 7% of 10,000 = 820 raw; x 100/190 (10% penetration) = 431.6 (owner 432). Slam = 160 + 7% = 860 raw -> 452.6 (owner 453). The old kit had 11% total max-HP at rank 4; the real total is 14% (7% sweep + 7% slam). Ranks 2 and 3 are interpolated (4/5/6/7 for both parts) and stay Estimated.
- **Passive = 10% armor penetration and 12.5% ability vamp** (owner tooltip). It was not modeled. Added (`mechanics.innateArmorPenPct 0.10`, `physicalAbilityVamp 0.125`). Auto 47.4 vs owner 48 and W 68.4 vs 69 now match within 1.5%.
- Tooltip says the ultimate-rank scaling does not apply: it is a flat 10%.
- Still unexplained (expected-fail tests kept): armor 77 / MR 52 (engine 3-4% low); E1+E2 45 (engine 42); R 183 (engine 158, about 48 raw above the tooltip's 200 + 10% missing HP at rank 2 = 300 on a dummy at exactly full HP); enhanced W 84 vs 105-based expectation; 933 and 706 combos are 5% and 6% above the sum of the parts (884 and 668).
- Edge vs center: center sweep = half of edge, so the engine's average Q depends on how often the sweep lands at the edge. The engine assumes the edge (the kit stores the edge value).

## Owner facts added later the same day
- Skill ranks used were Q4 W3 E1 R2; the dummy was at exactly 10,000 HP for R (so R's missing-HP term is 0 and the 183 is still 25 above the engine's 158: unexplained).
- **The game rounds every damage number up** (47.4 -> 48, 431.6 -> 432, 452.6 -> 453). The fixture tests and the Practice Tool verifier now compare against the rounded-up prediction. E1 (21.05 -> 22, owner 23), E1+E2 (42.1 -> 43, owner 45) and armor/MR are still off after rounding.

## Owner correction: ranks were Q4 W2 E1 R2; R tooltip is exactly 300
- Armor math (100 armor dummy): pen 10% -> takes 52.6% -> R 157.9; pen 20% -> 55.6% -> 166.7; pen 30% -> 58.8% -> 176.5. Owner's R of 183 means the dummy took 61% (effective armor 64, about 36% penetration). 210 would need effective armor 43.
- W at rank 2 is 100 raw (unenhanced) and 150 (enhanced) per the kit: that predicts 53 and 79 with 10% pen, but the owner read 69 and 84. The earlier "W rank 3 = 69" match was a coincidence of the wrong rank. Test changed to an expected-fail.
- So two abilities (R and W) take MORE than the auto and Q explain. Open hypotheses (none verified): the stored W/R base values are wrong; R and W have extra penetration or true damage; the game applies another bonus after a cast (the passive's Feint/empowered attack, 50% faster attacks, etc.).

## Round 3 readings (owner, ranks Q4 W2 E1 R2, same dummy)
R1 = 111, R2 = 183 (stable), W (unenhanced, rank 2) = 56, basic attack standing still = 50, basic attack after Feint (moving) = 64.
- With 20% effective penetration (dummy armor 80, takes 55.6%): auto 50 (49.8), W2 56 (55.6), R1 111 (111.1) all match. So today's readings say 20%, not 10%.
- Q (432/453) and the first-session auto 48 / W 69 fit 10-12%. The state differed between sessions. Hypothesis (unverified): passive penetration scales with the ultimate rank (10/20/30%, as the old kit note said) and R was at a different rank earlier.
- R2 = 183 is 1.65x R1 (tooltip says 1.5x): 183 / 0.5556 = 329 raw, about 10% above the tooltip's 300.
- Empowered auto = 64: 14 above a normal auto = about 25 raw extra damage (tooltip: 5 + 25% bonus AD + a "2.5%" term; bonus AD is 0 here). Unmodeled.
- The "round up" rule does not hold for R (111.1 -> 111, 183.3 -> 183), so rounding is not settled either.
No data changed.

## Resolution 2 (owner readings: auto 45 / 48 / 50 at R0 / R1 / R2)
- **Her passive armor penetration is 10% per ultimate rank (0 / 10 / 20 / 30%).** Modeled as `mechanics.innateArmorPenPctByUltRank [0.1, 0.2, 0.3]`. The tooltip's "10%" is the rank 1 value.
- This reconciles the earlier puzzles: the first session's separate Q readings (432, 453) and auto 48 were taken at R1 (10%); today's auto 50, W2 56, R1 111, E 45 are 20% (R2 pen)... except R1 111 which fits 20% not 10% (see below). The combo readings 933 (Q edge + slam) and 706 (Q center + slam) match 20% penetration exactly: (820 + 860) x 0.556 = 933.3 and (410 + 860) x 0.556 = 705.6. So Q at rank 4 = 7% + 7% max HP is confirmed on four independent readings.
- The first session's W 69 fits W rank 3 at 10% (68.4), so that session was Q4 W3 E1 R1 (9 points at level 9).
- **Still unexplained:** R. R1 = 111 (200 raw would give 105 at R1's 10%) and R2 = 183 (300 raw gives 167 at 20%): R seems to use a pen or a base higher than the tooltip. Armor 77 / MR 52 (engine 3-4% low) and the empowered auto (64 vs 50, extra about 25 raw) also stay open.

## Resolution 3: Feint-empowered attack, and how big the deviations really are
- **Empowered attack = 64** is the normal attack plus **5 + 2.5 per level beyond the first (25 raw at level 9)**, through 20% penetration: (90 + 25) x 0.556 = 63.9. (Owner: "2.5 damage per level"; counting 2.5 x 9 instead of 2.5 x 8 would give 65.3, which does not match.) The simulator cannot move between casts, so Feint is NOT modeled in fights; the formula is only pinned by a test.
- **Deviation table (engine vs owner, 20 readings across Jax and Ambessa):** the 16 readings that match have a mean absolute deviation of **0.41%** and a worst case of **1.3%**, with no consistent direction (Jax averages +0.26%). Whole-number display alone causes up to +/-1% on a 45-damage hit, so this is rounding noise, not a bias. **No global correction factor was applied**: a factor fitted to noise would make the exact cases (Q 933, E 45, W 56) worse and would hide the real errors.
- **The real outliers are different in kind:** Ambessa R (-5% at R1, -9% at R2), and her armor/MR (-3.0% / -3.7%). These need their own explanation, not a blanket factor.
- The Practice Tool verifier already allows 1.5% or 2 points as a pass, which is the honest band for everything else. Roster-wide, any champion whose Practice Tool reading is within that band is as good as these.

## Round 4 readings (owner, 2026-12-06; no items, 100 armor / 100 MR / 10k HP dummy, full HP)
| Level | R rank | AD | Basic attack | R |
|---|---|---|---|---|
| 5 | 1 | 73 | 39 | 111 |
| 8 | 1 | 86 | 45 | 111 |
| 9 | 2 | 90 | 50 | 183 |
| 12 | 2 | 105 | 59 | 183 |
| 13 | 3 | 110 | 65 | 270 |
| 15 | 3 | 121 | 72 | 270 |
- Autos match AD x (100 / (100 + 100 x (1 - pen))) with pen 10 / 20 / 30% (all within display rounding; rounding is up for most, not all).
- **R does not depend on AD:** the same number at two levels of each rank. No hidden AD scaling.
- **R vs the tooltip (200 / 300 / 400 raw, passive pen):** engine 105 / 167 / 235, owner 111 / 183 / 270 (-5%, -9%, -13%). Implied raw at the passive's pen: about 210 / 329 / 459 (+5%, +10%, +15%), or equivalently the tooltip raw through an effective armor of 80 / 64 / 48 (those are exactly the passive pen applied twice: 81 / 64 / 49, which gives 111 / 183 / 269; R3 is 1 off).
- Two hypotheses, not separable on a 100-armor dummy: (H1) R applies the passive penetration twice; (H2) the Global R base is higher than the CN tooltip. NOT applied to the data. Test to separate them: R at a rank with a large percent-penetration item.
- Missing-HP test: sequence 456, 64, 478, 64, 23, 23, 64 (Q edge 456 and slam 478 match 20% pen: 820 / 860 raw). The listed numbers add up to 1172, the owner wrote 1169, and the R2 reading after the sequence was not sent yet.

## Round 4b: missing-HP test and Serylda's Grudge (owner, 2026-12-06, level 9, ranks Q4 W2 E1 R2)
- Combo in order: Q edge 456, auto 64, Q slam 478, auto 64, E 23, E 23, auto 64. Dummy HP after: **8,832**, so missing HP = **1,168** (the numbers sum to 1,172: each is rounded up). **R2 = 297** (full HP: 183).
- With Serylda's Grudge (owner tooltip: +50 AD, +35% armor pen, 15 haste, slow below 60% HP): AD 140, pen shown as 55% total (20 passive + 35 item). **R2 = 236, empowered auto = 123**, dummy at full HP.
- Fixed: Serylda's Grudge gave 45 AD in our item data (CN `cnLiveStats` and the CN text say 50; the owner's AD 140 = 89.7 + 50).
- Pen stacking looks ADDITIVE: empowered raw = AD 140 + 5 + 2.5 x 8 + 25% x bonus AD 50.3 = 177.6; through armor 45 (55% pen) = 122.5 -> 123. The engine multiplies (48%) and would give 117. One reading, not applied (expected-fail test); a plain basic attack with the item would confirm.
- **R analysis:**
  - Missing HP: R2 gained 114 (183 -> 297) for 1,168 missing, so 9.8% of missing HP per point through the 20%-pen multiplier (0.5556): raw coefficient about 17.6%, not the tooltip's 10%. 297 / 0.5556 = 534.6 raw; if R's full-HP raw is 329.4, the missing-HP term is 205 raw = 17.6% of 1,168.
  - Item: R2 raw implied at armor 45 is about 342 (236 / 0.6897) versus 329.4 without the item: +12.8 raw for +50.3 bonus AD = about 25% bonus AD.
  - Rejected: "passive pen applied twice" (the item run would give 221-232, not 236) and "constant higher Global base" (the item run gives 342, not 329). A constant damage amplifier also fails (1.098 without the item, 1.14 with it).
  - Best current fit (NOT applied, Estimated): R2 raw = 329 + 25% bonus AD + about 17.6% missing HP, and the ranks 1/2/3 full-HP raw are about 211 / 329 / 459 against the tooltip's 200 / 300 / 400. This looks like extra scaling terms the tooltip text does not show. Needed: the in-game R tooltip text (every number and ratio) at ranks 1-3, with and without the item.

## Resolution 4 (2026-12-06): R solved from the owner's tooltip text
Owner's R2 tooltip: passive 10/20/30% armor pen and 12.5/15/17.5% ability vamp by rank; active 300 (ranks: 200 / 300 / 400) + **17.5% of the target's missing HP**, plus 0.05% per bonus AD and per AP (20% with Serylda's 50 bonus AD).
- My earlier "extra raw damage" fits were wrong: I had treated full-HP R as having no missing-HP term. **The missing-HP term counts the HP the cast's own base damage already took** and goes through armor again. R2 on the 100-armor dummy: base 300 x 0.5556 = 166.7; bonus 17.5% x 166.7 = 29.2 raw x 0.5556 = 16.2; total 182.9 -> 183 (owner 183). After 1,168 missing: (1,168 + 166.7) x 17.5% x 0.5556 + 166.7 = 296.5 -> 297 (owner 297). With Serylda's (55% pen, mult 0.6897, rate 20%): 206.9 + 20% x 206.9 x 0.6897 = 235.4 -> 236 (owner 236).
- R1 (111) and R3 (270) fit rates of **10% and 25%** (7.5 points per rank around the tooltip's 17.5%). These two rates are Estimated (fitted); only the rank 2 text has been seen.
- **Armor penetration adds:** passive 20% + Serylda's 35% = 55% (plain auto 97, empowered auto 123). Innate penetration now adds to item penetration instead of multiplying (applies to every champion with innate pen).
- Serylda's Grudge AD: 50, not 45.
- Not modeled: passive vamp by rank (12.5/15/17.5%; kit has a flat 12.5%), R's damage reduction and suppress, the 35% refund on a miss.
- Engine: `Ability.missingHPAfterBase`, `scaling.targetMissingHPPer100BonusAD/AP`, `TargetDummy.missingHPPct` (default 0.5 Heuristic; full-HP Practice Tool dummy = 0). Tests: "Practice Tool fixture: Ambessa".

## Resolution 5 (2026-12-06): rank 1 and 3 tooltip text confirms the R rates
Owner's tooltip text by rank: armor pen 10/20/30%, damage reduction 10/20/30%, base 200/300/400, ability vamp 12.5/15/17.5%, missing-HP rate 10% / 17.5% / 25% (plus 0.05% per bonus AD and AP). The fitted R1/R3 rates are now tooltip-confirmed (still Measured through the readings 111/183/270). Added: passive ability vamp by ultimate rank (0 before the ultimate; the owner has not hit-tested vamp, and its value before level 5 is unknown). Not modeled: R's damage reduction and suppress, 35% refund on a miss.
