# Practice Tool test: Ambessa (blind prediction)

Same method as Jax (`docs/practice-tool-jax-trinity.md`), but this time the predictions are committed BEFORE the readings exist. Evidence label for the readings: **Measured** (owner, Global 7.3). Nothing below the "Predictions" heading was changed after the commit that added it.

## Setup (owner chooses; these are the ones predicted)
- Ambessa level 9, no items, no keystone (runes that add no damage), skill ranks **Q3 W3 E1 R2**.
- Dummy: 10,000 HP, **full HP when you hit it**, 100 armor, 100 magic resist.
- Write down Ambessa's stats panel first (AD, attack speed, armor, MR, HP).

## Predictions (engine as of commit b1f66fc, before any Ambessa reading)
| What | Engine prediction on the dummy | How it is built |
|---|---|---|
| Ambessa at level 9, no items | AD 89.7, attack speed 0.898, armor 74.7, MR 50.1, HP 1505 | stats formulas (the Jax stats matched within 1) |
| Basic attack | 44.8 | AD 89.7 x 100/(100+100) |
| Q rank 3, whole cast (sweep + slam) | 615 | (230 base + 10% of 10,000 max HP) x 0.5. The kit sums both parts: sweep 100 + 6 to 7%... slam 130 + 4%; the engine uses 10% total at rank 3 |
| W rank 3 (the "enhanced" version) | 97.5, plus a shield of 50 (bonus AD is 0 so no extra) | (195) x 0.5 |
| E rank 1 (cast + recast summed) | 40 | 80 x 0.5 |
| R rank 2 on a FULL-HP dummy | 150 (300 base, 0 missing HP) | the engine's own number is 400 because it assumes the target is at 50% HP |
| Ambessa passive (armor pen 10/20/30% and ability vamp 12.5/15/17.5%) | NOT modeled: predictions above assume 0% pen | If pen applies as 20% at ult rank 2, expect every ability above about 11% higher (100 armor becomes 80) |

## Readings to record (3 times each; mark crits)
1. Stats panel (AD, attack speed, armor, MR, HP, shield amount if shown).
2. One basic attack.
3. Q: the damage of each part if the game shows two numbers (sweep, then slam), and the total.
4. W: unenhanced (first use) and enhanced (after the condition that enhances it), with the shield amount.
5. E: the cast hit and the recast hit separately.
6. R on a full-HP dummy. Then, if you can, R after the dummy has lost a known amount of HP (note its HP).
7. The same basic attack and Q after R has been cast once (does the passive armor pen appear in the numbers?).
8. 15 basic attacks, total damage.

## Pass / fail
Same rule as the verifier: within 2 points or 1.5 percent. A miss is a finding, not a failure of the owner: it tells us which formula or passive in the data is wrong (Q's percent max HP split, W enhancement, the passive).
