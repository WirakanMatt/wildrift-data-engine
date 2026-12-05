# Owner-reported failing cases (2026-12-05)

Source: owner play experience, Global 7.3. Evidence: **Heuristic / owner-reported (n = 1 each)**. They are not Measured data. They are the first things the rebuilt model must get right, and they are encoded as expected-to-fail tests in `app/src/engine/calculator.test.ts` (`it.fails`), which flip to errors once fixed so the marker gets removed.

1. **Jayce.** App starts with Eclipse. Owner's best build: Manamune (becomes Muramana quickly thanks to mana per auto/ability) -> Youmuu's Ghostblade -> Serylda's Grudge or Lord Dominik's Regards.
2. **Ambessa.** (Owner game was against Garen; the reproduced test uses the generic target, and the Garen-lane build differs, so capture the lane inputs.) App builds Black Cleaver + Spear of Shojin + Sundered Sky. Owner was "demolished" by Garen in the last game (still won). Complaint: item 1/2/3 power spikes are weaker than they should be. No preferred alternative recorded yet.
3. **Runes.** App keeps choosing Conqueror or Ice Overlord with the same minor page. Owner's observed page: Grasp of the Undying keystone (Resolve), Brutal / Last Stand / Legend: Haste rows (Precision), Sudden Impact secondary (Domination). So the keystone and the primary rows can come from different trees; whether each of the three primary rows can independently use a different tree is unverified. The data model keeps the keystone separate from `RunePage` (which has one `primaryTree` for the three rows), so the owner's page is representable; the problem is how the rule layer chooses.

## Status after Phase 0 (this commit)
Math fixes did not change these picks (checked: Jayce still Eclipse first, Ambessa still Cleaver/Shojin/Sundered, both Conqueror). The cause is the item scorer and rune template, which are the Phase 3 rebuild.
