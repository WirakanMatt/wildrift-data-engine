# Owner-reported failing cases (2026-12-05)

Source: owner play experience, Global 7.3. Evidence: **Heuristic / owner-reported (n = 1 each)**. They are not Measured data. They are the first things the rebuilt model must get right, and they are encoded as expected-to-fail tests in `app/src/engine/calculator.test.ts` (`it.fails`), which flip to errors once fixed so the marker gets removed.

1. **Jayce.** App starts with Eclipse. Owner's best build: Manamune (becomes Muramana quickly thanks to mana per auto/ability) -> Youmuu's Ghostblade -> Serylda's Grudge or Lord Dominik's Regards.
2. **Ambessa.** (Owner game was against Garen; the reproduced test uses the generic target, and the Garen-lane build differs, so capture the lane inputs.) App builds Black Cleaver + Spear of Shojin + Sundered Sky. Owner was "demolished" by Garen in the last game (still won). Complaint: item 1/2/3 power spikes are weaker than they should be. No preferred alternative recorded yet.
3. **Runes.** App keeps choosing Conqueror or Ice Overlord with the same minor page. Owner's observed page: Grasp of the Undying keystone (Resolve), Brutal / Last Stand / Legend: Haste rows (Precision), Sudden Impact secondary (Domination). So the keystone and the primary rows can come from different trees; whether each of the three primary rows can independently use a different tree is unverified. The data model keeps the keystone separate from `RunePage` (which has one `primaryTree` for the three rows), so the owner's page is representable; the problem is how the rule layer chooses.

## Status after Phase 0 (commit 67d2ecd, 2026-12-05)
Math fixes did not change these picks (checked: Jayce still Eclipse first, Ambessa still Cleaver/Shojin/Sundered, both Conqueror). The cause is the item scorer and rune template, which are the Phase 3 rebuild.

## Ambessa vs Garen game (owner-supplied summary, 2026-12-05)
Source: a match summary the owner pasted from a notes tool (19:36, Legendary ranked, won 41-26). Evidence: **owner-reported, n = 1**. Mechanics claims inside that summary (Garen W reduction, R execute threshold, Ambessa R passive effects, advice such as Eclipse / Death's Dance / Serylda's) were **not verified** and are not used as facts.
- Ambessa (solo lane) went 3/6/11, 12,593 gold, behind Garen (11/6/5, 15,925 gold). Final items: Black Cleaver, Spear of Shojin, Sundered Sky, Plated Steelcaps, plus unfinished Executioner's Calling and Caulfield's Warhammer (about 2,000 gold unspent in components).
- Garen's observed build: Black Cleaver, Stridebreaker, Thornmail, Amaranth's Twinguard, Jaurim's Fist, Plated Steelcaps. Enemy team: Garen, Ekko, Corki, Morgana, Nami. Garen ran Conqueror (per the notes). Ambessa's rune page and levels were not recorded.
- Use: add a lane-specific case (Ambessa vs Garen at a stated level and gold) once the owner confirms the rune page; the preferred alternative build is still the owner's call.
- Data point added: **Trinity Force gives 36 AD** (owner confirmed in game, Global 7.3). Engine had 30; fixed. HP 333 and haste 15 from live CN data are still unconfirmed for Global.
- Owner's rune page for this game: Conqueror, Brutal, Last Stand, Legend: Haste, secondary Overgrowth. This is exactly what the app suggests for Ambessa now (Conqueror / Brutal / Last Stand / Legend: Haste / Overgrowth), so the runes were not the cause. The owner says the lane was rough from level 1, so this case is a **lane-start (early game) problem**, not a late-build one: the model has no level 1-3 trade model, and Garen's early power is not captured. Still open: which build or start the owner would have wanted.

## Why the two expected-fail tests stay (2026-12-06)
Checked with the fight simulator (Ambessa now has real ranks, Feint, R):
- **Ambessa vs Garen:** at 2, 3 and 4 items and levels 9, 11 and 13 the simulator says Ambessa WINS with the rule build (advantage 1.2 to 1.55) and wins by slightly more with the simulation's own item pick (Terminus, Goredrinker, Death's Dance, Shojin, Twinguard: 1.45 to 1.73). So the owner's lost lane is not reproduced by item choice: the model has no level 1-3 trades, no Garen silence / W / execute, and no gold state (Ambessa was behind 12.6k to 15.9k). Making the test pass by banning the Cleaver/Shojin/Sundered trio would be fitting to one game. Needs: early-game scenario (phase C) and Garen's CC.
- **Jayce:** ranged versus melee, and the simulator has no range or kiting; it picks Goredrinker/Terminus (advantage negative either way). Needs range and CC.
Both tests keep `it.fails` until those exist.
