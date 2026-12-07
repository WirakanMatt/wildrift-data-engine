> **Update 2026-12-06 (owner decision): labels now come from Wild Rift Core (computed 5-item builds, robots.txt allows) instead of WildRiftFire.** Result with the new labels: rule engine 281/720 = 39.0%, math engine 130/720 = 18.1%. wrchina.gg is NOT used: its LICENSE.txt (https://wrchina.gg/LICENSE.txt) forbids scraping and its robots.txt says anti-scraping; if the owner wants it as a label, the owner reads builds by hand and pastes them. `pipeline/fetch_core_builds.py` replaces `fetch_community_builds.py`. The old WildRiftFire numbers below are historical.

# Agreement between our builds and community builds (2026-12-06)

Labels: WildRiftFire guide pages for all 144 champions (`pipeline/community_builds.json`, copy in `app/src/engine/data/`), owner-authorized, **Heuristic opinion, not truth**. Metric: how many of the 5 non-boot items in the community final build our Standard build also contains (boots are skipped: the data uses tier-3 boots, the guides tier-2). Test: `app/src/engine/communityAgreement.test.ts` (floors: rules 40%, math 25%).

| Engine | Items | Keystone |
|---|---|---|
| Rule engine (default) | 288 / 720 = 40.0% | 61 / 144 |
| Pure-math engine (before class auto uptime) | 137 / 720 = 19% | 35 / 144 |
| Pure-math engine (after class auto uptime) | 189 / 720 = 26.3% | 45 / 144 |

By class (items, rule engine / math): Fighter 31 / 30 of 140, Specialist 13 / 9 of 55, Slayer 50 / 29 of 120, Tank 33 / 25 of 85, Mage 71 / 36 of 140, Marksman 67 / 41 of 115, Controller 23 / 19 of 65.

## What changed this round (Option 1 / 3)
- **Class auto-attack uptime** (`AUTO_UPTIME` in `calc/keystoneWindows.ts`, Estimated): the window math valued every champion as if it auto-attacked 100% of the time, so mages with incomplete kits picked BotRK, Terminus, Stormrazor (math engine Mage items: 5 / 140 -> 36 / 140). Marksman 1.0, Fighter 0.9, Assassin 0.55, Bruiser 0.7, Tank 0.5, Mage 0.25, Enchanter 0.3.
- Durability weight sweep (x1, 0.75, 0.5, 0.35, 0.2) moved the math engine by at most 1 point (tune half 25 to 28%, held-out half 26 to 27%): the durability weight is NOT the problem, so it stays at 1.
- Keystone agreement for the rule engine rose 56 -> 61 / 144 because ramp keystones (Lethal Tempo) stopped being valued on champions that do not auto-attack all fight.

## The item-layer worklist (what the data says is wrong, in order)
Math engine over-picks (not in the community build): Gargoyle Stoneplate 64, Blade of the Ruined King 57, Terminus 49, Amaranth's Twinguard 36, Riftmaker 30, Spear of Shojin 28, Force of Nature 25, Malignance 25, Stormrazor 23, Liandry's 21.
Math engine under-picks: Infinity Orb 33, Guardian Angel 27, Zhonya's Hourglass 21, Void Staff 20, Thornmail 19, Rabadon's Deathcap 17, Bloodthirster 17, Lord Dominik's Regards 16, Serylda's Grudge 15, Trinity Force 14.
Rule engine over-picks: Shojin 33, Gargoyle 28, Malignance 27, Black Cleaver 25, Riftmaker 18, BotRK 17, Twinguard 17. Under-picks: Guardian Angel 27, Zhonya's 21, Thornmail 19, Twinguard 14, Rabadon's 14, Galeforce 14, Infinity Orb 13.

Reading it: items whose value is NOT a stat (Guardian Angel's revive, Zhonya's invulnerability, Thornmail's reflect and anti-heal, Galeforce's dash, Infinity Orb) are not valued, and items with big flat stats plus a shield or sustain (Gargoyle, Twinguard, Riftmaker, Force of Nature) are valued too high. That is exactly the item layer of Option 1: each of these ~20 items needs its passive modeled once from its tooltip, with a Practice Tool reading where the owner has the item.

## Option 4 (context swaps) groundwork
The guides' situational lists map to universal effects: vs Crowd Control (91 champions) = cleanse/tenacity; vs Shielding (60) = shield reduction; vs Healing (41) = anti-heal; vs AP / CC (36) and vs Ability Power (15) = magic resist; vs Burst (30) = revive / invulnerability / shields; vs Crits (29) = crit reduction; vs Tanks (20) = armor and magic penetration; vs Attack Speed (14) = armor / on-hit reduction. None of the cleanse, shield-reaver, anti-heal and revive values exist in the model yet, so Option 4 waits on the same item layer.
