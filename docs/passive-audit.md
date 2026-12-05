# Champion passive audit (2026-12-05)

Question: after Jax's passive turned out to be invented, which other champion passives carry made-up numbers?

Method: listed every passive in `app/public/api/latest/champions.json` that has numbers the engine reads, and compared each with its own description text and the owner-verified kit notes (`pipeline/global_verified_kits.json`). Nothing here is Measured unless it says so.

## The 7 passives with numbers
| Champion | What the engine uses | Matches its own description? | Status |
|---|---|---|---|
| Jax | +30% stacked attack speed; R passive magic 75/130/185 (+70% AP) every 3rd hit by ultimate rank | Now yes | **Measured** (15 autos = 1271 vs engine 1270; owner, 2026-12-05). The +30% stack speed is not yet timed |
| Mordekaiser | 30% AP magic on every auto; 15% innate magic pen | Yes (text says every basic attack) | Heuristic (taken from text; the storm aura max-HP damage is not modeled) |
| Volibear | 11 to 60 magic (+45% AP) on every auto, 5-stack attack speed | Yes numerically (11 + 3.5 per level reaches 60 at level 15), but the text says the on-hit needs 5 stacks and the engine applies it from the first hit | Heuristic. Optimistic for the opening seconds |
| K'Sante | 2% of target max HP on every combo (text says 1% to 2%, after an ability mark) | Takes the maximum, no mark requirement, and ignores the 12 flat | Heuristic, upper bound |
| Kayn (Rhaast) | 30% of physical ability damage as healing | Text gives no number; 0.3 is unverified | Estimated. Was healing from autos too: the fight simulator now applies it to ability damage only (this commit) |
| Smolder | Q gets +7.5% damage per 10% crit (max 75%) | Yes | Heuristic, consistent with text |
| Jax passive speed | see Jax | | |

## Findings
1. **Only 7 of 144 passives have any numbers.** The other 137 passives are modeled as nothing. That is a silent zero, not a measured zero. Four of them describe damage, healing or shields in their text: Jayce, Kayn (Shadow), Renekton, Sylas.
2. **"Verified kit" does not mean verified passive.** Jax's verified abilities (Q, W, E) held up in the Practice Tool: all matched the app kit. What was wrong was his passive, which the verified note had marked as "not modeled" while the engine carried an invented on-hit instead. (An earlier version of this audit claimed W was missing AD scaling. That was my misreading of the readings; the owner corrected it and the data was restored.) The 16 verified kits are checked against in-game tooltips; only Jax has also been checked against hits on a dummy.
3. **Ambessa's passive** (armor penetration and ability vamp) is listed in the verified notes as not modeled. It matters for the Ambessa vs Garen case.
4. **Other shared issues from the review:** abilities with a 1 second cooldown (Teemo R, Shyvana R) and the Sylas passive entry are charge or resource gated, not spells.

## What would make this trustworthy
- A Practice Tool hit test like the Jax one for each verified-kit champion (one auto, each ability once, and 15 autos). Each takes about 10 minutes and turns "verified" into Measured. Priority by how many players pick them: ask the owner.
- Mark all unmodeled passives as `unknown` in the UI, never as zero effect.
- Add the passive of any champion the owner tests and finds wrong, using the same fix path as Jax (data + fixture test).
