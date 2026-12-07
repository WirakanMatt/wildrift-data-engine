# Ambessa round 4: isolating R and armor/MR (protocol, 2026-12-06)

Why this exists: the two open Ambessa mismatches cannot be solved from the readings we have. Nothing in the engine data was changed (no fitting without a tooltip).

## What the existing numbers say
**Armor/MR (level 9, no items, owner: armor 77, MR 52; engine 74.7 / 50.1).**
- HP (1505) and AD (89.7) match with the same growth multiplier 7.04, so the growth curve is right.
- Armor needs 7.56x and MR 8.0x to reach the readings, so a different multiplier does not explain it (it would break HP and AD).
- Gaps are +2.3 armor and +1.9 MR. Candidate causes, none verified: (a) Global base or growth differs from CN (CN: armor 43 + 4.5/level, MR 36 + 2/level); (b) a rune shard or minor rune on the owner's page that adds flat armor/MR; (c) a passive/stat bonus not in the tooltip.
- One level cannot tell (a) from (b) from (c).

**R (dummy at full HP, so the missing-HP term is 0).**
- Tooltip raw 200 / 300 / 400. Readings: R1 = 111, R2 = 183.
- If the tooltip is right, the dummy took 55.5% (R1) and 61% (R2): effective armor 80 and 64. Auto, W and Q at the same ranks fit pen 10% (R1) and 20% (R2), i.e. armor 90 and 80. So R either has its own extra pen or a higher raw base. Raw implied at the passive's pen: 211 (R1, +5.5%) and 329 (R2, +9.7%).
- The two hypotheses give different predictions on a 0-armor dummy: tooltip-right says 200 / 300; raw-base-wrong says about 211 / 329.

## Protocol (ask the owner; send the numbers together with the setup)
Record rank of Q/W/E/R, level, items (none), keystone (none), runes page, and the dummy's HP/armor/MR for every reading.
1. **Stats at level 1 and level 15** with no items: AD, armor, MR, HP. (Level 1 isolates base; the two together give the true per-level growth.) Also say whether any rune page / shard is equipped, and what it gives.
2. **Which armor/MR values can the dummy be set to?** (Owner: 50 is not possible.) List the options. If 0 exists, use it for R1/R2/R3 at full HP. If only 100 exists, read R at R1, R2, R3 on it plus a basic attack at each rank, all at full HP.
3. **R at 100 armor, R3** (pen 30% expected: 400 x 100/170 = 235).
4. **R2 with known damage already dealt (replaces the 50% HP idea; the dummy cannot sit at 50% without damage).** The damage numbers on screen are already after armor, so they equal HP actually lost. Missing HP at the cast = the sum of every number shown before R.
   - Step A: full-HP baseline. Dummy fresh, R2, write the number (expect 183 again).
   - Step B: reset cooldowns, wait for the dummy to reset. Hit it with Q (edge sweep + slam on one cast, expect 933 total) and, if still inside the reset window, E and a basic attack. Write EVERY number shown, in order, then cast R2 immediately. If the dummy's HP number is visible, write it just before R.
   - Missing HP D = sum of the numbers (each rounded up, so error is at most 1 per number; use few big hits). Prediction if the tooltip term is right: R = (300 + 0.10 x D) x 100/180. With D = 933 that is 218.5 (tooltip) versus 183 at full HP, a +35 jump. Any other value tells us the missing-HP term is wrong.
   - Repeat Step B once with a different D (for example only a basic attack and E) to see the same slope.
5. **Basic attack at R3, 100 armor** (expected 100/170 x 89.7... use the panel AD): confirms 30% pen on autos.

## Decision rules (set before the data arrives)
- If 0-armor R1/R2/R3 = 200/300/400 (within rounding): tooltip is right, R has extra pen or a post-pen bonus; fix by modeling R's pen from the 100-armor readings, not by changing base.
- If 0-armor R is about 211/329/~450: base values in the Global kit are wrong; ask for the tooltip text of R at each rank before changing.
- If level 1 armor is not 43 or MR not 36: Global base differs from CN; ask for the level-15 reading and change base and growth from both, not from level 9.
- If level 1 and 15 match CN: the gap is a rune/stat bonus; document it, no data change.

## Update 2026-12-06: owner readings, armor/MR resolved
Level 1: AD 58, HP 660, armor 45, MR 38, AS 0.80. Level 15: AD 121, HP 2340, armor 110, MR 66, AS 0.90. The dummy only offers 100 armor / 100 MR / 10,000 HP (no shards in the game; only runes and items add stats).
- Level 1 shows Global base armor 45 and MR 38 (CN: 43 and 36). MR growth 2.0 and HP/AD growth already fit. Armor growth must be 4.61 to satisfy both level 9 (77) and level 15 (110) inside display rounding.
- Applied; test added. R is still open: remaining readings are R1-R3 at 100 armor with a basic attack at each rank, and the damage-already-dealt R2 test (step 4).
