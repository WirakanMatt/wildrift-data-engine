# Measured facts and simulator rules (single source of truth)

Everything the owner has measured or read from tooltips, and how the engine uses it. Read this before asking the owner anything again; add to it at the end of every Practice Tool session. Each line has a test (names in quotes are in `app/src/engine/calculator.test.ts`).

## Game conventions (Measured, owner)
- Damage on screen is a whole number, usually rounded up (Ambessa R 111.1 showed as 111). Test tolerance: 2 points or 1.5%.
- Armor/MR reduce damage by 100 / (100 + resist). The Practice Tool dummy offers only 10,000 HP, 100 armor, 100 MR (no shards in the game; only runes and items add stats).
- "Verified kit" means tooltip-checked, not hit-tested. Ranks and the dummy's state go with every reading.
- Percent armor penetration from a champion's innate passive ADDS to item penetration (Ambessa 20% + Serylda's 35% = 55%: plain auto 97, empowered auto 123). Engine: `aggregateStats` (innate pen added, not multiplied).
- Levels: ultimate unlocks at 5, ranks at 9 and 13. Basic ability ranks follow a champion's `skillOrder` when known: one point in each basic in priority order, then fill the first to 4, then the second, then the third (Ambessa level 9 = Q4 W2 E1 R2). Without a skill order the engine spreads points evenly (Estimated).
- Base stats come from the in-game panel, not CN: Global can differ (Ambessa armor base 45, MR base 38; CN says 43 and 36). Panel readings at level 1 and level 15 pin base and growth.

## Ambessa (all Measured or tooltip text from the owner, 2026-12-05/06)
- Stats: L1 AD 58, HP 660, armor 45, MR 38, AS 0.80; L9 armor 77, MR 52; L15 AD 121, HP 2340, armor 110, MR 66, AS 0.90. ("armor 77 and MR 52", "stats panel at level 1 and 15")
- Passive: armor pen 10/20/30% and ability vamp 12.5/15/17.5% by ULTIMATE rank (0 before level 5). ("basic attacks at levels 5/8/9/12/13/15", "passive ability vamp")
- Feint (every cast gives an empowered attack, max 3 stacks, 4s): Q 2 stacks (two casts), W 1, E 1 (both parts give only one), R 1. Empowered attack = normal attack + (5 + 2.5 x (level - 1) + 25% bonus AD) physical, through armor. Simulator: `SimActor.feint`, `SimAbility.feintStacks`; evaluateBuild exposes `feintBonusDamage`. ("Feint: each cast adds its stacks", "level 9 with the owner's Q4 W2 E1 R2 allocation")
- Q rank 4 edge + slam = 456 + 478 at 20% pen (7% + 7% max HP). E1 + E2 = 23 + 23.
- R: base 200/300/400 + missing-HP rate 10% / 17.5% / 25% (+0.05% per bonus AD and per AP). The missing-HP term counts the HP the cast's own base damage already removed and passes through armor again. R readings 111 / 183 / 270 (full HP), 297 (after 1,168 damage), 236 (with Serylda's). Engine: `Ability.missingHPAfterBase`. ("R ranks 1/2/3", "R2 after 1,168", "with Serylda's Grudge")
- Serylda's Grudge gives 50 AD (was 45 in our data).

## Owner decisions on what the 1v1 simulator models (2026-12-06)
- NOT modeled, on purpose: Ambessa R's suppress and damage reduction (almost nobody can hit her while she casts it, so the reduction rarely matters in a 1v1); the 35% R cooldown refund on a miss (the simulator assumes every ability hits).
- Modeled: Feint empowered attacks as above.
- Measured (owner, 2026-12-06): the empowered attack's FULL damage heals with ability vamp, and empowered attacks CAN crit (crit multiplies the bonus too). Feint's +50% attack speed applies to the empowered attack (modeled as the next auto coming 1/1.5 as late); owner: it matters for last hits but far less than attack speed on auto-attack champions (Yasuo, Yone, Jinx, Yunara, Twitch), where it is a small term.

## Still unmeasured or Estimated (do not present as Measured)
- Simulator timing constants (first cast 0.15s, 0.3s spacing, shield seconds), skill order after level 9, Ambessa vamp before level 5, the size of Feint's attack-speed effect (modeled as a shorter next-auto delay), range, CC, mobility, early levels 1-3.
- Attack speed between levels 1 and 15 for Ambessa is interpolated.
- Other champions' base stats may differ from CN the same way Ambessa's did (audit: ask for level 1 and level 15 panel readings per champion).

## Simulator behavior now live (2026-12-06)
- Missing-HP damage (Ambessa R and any ability with a missing-HP term) is computed from the target's HP at the instant of the cast, not from a fixed 50%: `abilityBreakdown[].missing`, `SimAbility.missing`.
- Feint stacks, crit, heal and attack speed: see Ambessa section.

## Crowd control rules (Measured, owner, 2026-12-06)
- CC from different champions, different abilities of one champion, or autos (Nautilus passive root + Q stun + R knock-up) CHAIN: when each lands at the right time the target is controlled for the sum of what is left to run.
- One CC never ADDS its duration on top of a running one: a new CC of the same kind ends at max(current end, now + duration). Two 1.5s roots, the second landing with 0.5s left = 2.5s total; landing after the first ended = 3.0s. Holds for stun, root, slow, knock-up and any other CC.
- Hard CC on a channeling champion stops the channel.
- Simulator: `SimAbility.cc` (stun, silence), tested in "CC durations do not add" and "a stun delays...".

## Skill orders (2026-12-06)
- Source: WildRiftFire guide pages (owner-authorized, robots.txt checked), Heuristic. `pipeline/skill_orders.json` -> `Champion.skillSchedule` (level at which each rank of Q, W, E is learned); R follows the Measured 5 / 9 / 13. Ambessa uses the owner's Measured order instead (Q4 W2 E1 at level 9).

## Range model (2026-12-06; owner approved A1, ranges Heuristic)
- Tencent's hero files have NO attack range, and the old `isRanged` flag was wrong for most of the roster (only Gnar and Smolder were flagged: Jinx, Caitlyn, Lux and 66 others read as melee). `pipeline/champion_ranges.json` (Claude's game knowledge, Heuristic, owner to confirm) now sets `isRanged`, `rangeType`, `attackRange` (melee 175) and `gapCloser` for all 144 champions.
- Fight rule: the shorter-ranged fighter cannot act for (range gap / its move speed) seconds, or 0.3s if its kit has a gap-closer; gaps under 100 units count as the same class. Kiting after contact is NOT modeled. `closingTime`, `SimActor.startDelay`.
- Fixing the flag also changes anything that reads `isRanged` (Grasp's ranged damage factor, spellblade ranged values, legality rules): golden updated.
