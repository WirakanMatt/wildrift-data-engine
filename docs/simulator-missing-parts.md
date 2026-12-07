# Simulator: everything still missing, and exactly what Claude needs (2026-12-06)

Goal: finish the simulator so item and rune picks for any champion can be built on it. Three parts: **A. answers** (decisions only the owner can make; each has a recommendation, so "agree" is a valid reply), **B. Practice Tool data** (exact steps and the format to send), **C. what Claude does without the owner**. Facts already measured are in `docs/measured-facts.md` and are not asked again.

## A. Answers needed (reply with the number and "agree" or your change)

**A1. Range and kiting (needed for Jayce, Jinx, Twitch, any ranged-vs-melee).**
Recommendation: model it from numbers, not opinion. A ranged fighter gets free hits while a melee fighter closes the gap: free seconds = (ranged attack range - melee attack range) / (melee move speed). A melee fighter with a dash or gap-closer in its kit closes it instantly. After contact, both trade normally. Ranged vs ranged: both trade from the start. Kiting after contact is NOT modeled (too player-dependent), and the result says so.
Needed from you: (a) agree? (b) should a ranged fighter be allowed to walk away while melee chases after contact for N seconds (recommend 0)? (c) which champions in your game have gap-closers that you consider "instant" (Claude will propose from the kits' dashes and you correct).

**A2. Crowd control.**
Recommendation: hard CC (stun, knock-up, suppress, root, charm, fear, sleep) = the target cannot attack or cast for the full duration, shortened by no tenacity (no source for tenacity in 7.3); slows only reduce move speed (matters only for the range model); silence stops casts but not attacks; blind and disarm are listed as unsupported. Duration is read from the tooltip. If CC lands on a target that is already CC'd, durations do NOT stack (the longer one wins).
Needed: agree? And tell me if any hard CC does something different in Wild Rift (for example, does a suppress let the target still use summoner spells, does knock-up cancel an auto in progress).

**A3. Early game, levels 1-3.**
Recommendation: a "first trade" scenario at levels 1, 2 and 3 with Ambessa-style skill points (Q first, then W, then E, from `skillOrder`), the starting item you choose, and both champions at full HP and mana, trading for 6 seconds with abilities used on cooldown. No minions, no wave, no runes except the keystone that takes effect at level 1.
Needed: (a) which starting items are real choices in Wild Rift (names and gold), (b) starting gold, and gold per level you expect at 1-3 min, (c) does the keystone work at level 1, (d) do you trade through minions in this lane or is it a clean duel? (recommend clean duel, labeled).

**A4. Skill order for the other 143 champions.**
Recommendation: you will not type 143 orders. Claude fills a default from each champion's kit (the ability with the highest base damage or the one with the shortest cooldown first, ultimate by rule) labeled **Heuristic**, and you correct only the champions you play or fight. Needed: agree? And the order of priority for the first 15 champions you want corrected (the ones you play and face most).

**A5. Ability shields.**
Recommendation: a shield starts when the ability is cast (not at the opener), lasts its tooltip duration, absorbs before HP, and does not stack with itself. Needed: agree? Is a shield from a spell blocked or consumed first by the next hit, or does it expire first? (Recommend consumed by the first hits.)

**A6. Multi-second abilities (Renekton R, Garen E, Fiddlesticks-style channels).**
Recommendation: Claude parses duration and tick text from CN tooltips and lists every ability it could not classify. For classified ones: damage spreads evenly over the duration, ticks every 0.5s, stops if the caster dies. Needed: agree? And for channels you can be interrupted out of (Fiddlesticks W, Katarina R): in a 1v1 where the enemy has hard CC, does the channel stop? (Recommend yes.)

**A7. Which output do you trust first?** The first recommender built on this will be wrong for some champions. Recommendation: label every pick **Modeled** with the list of what it did not simulate, and run the old rule build next to it until a champion has passed three Practice Tool or game checks. Needed: agree? Or do you want the simulation pick to be the default right away?

## B. Practice Tool data (exact steps, one block per item, send in the format shown)

Always include: level, ranks (Q/W/E/R), items, runes, dummy state (10,000 HP, 100 armor, 100 MR, full HP).

**B1. Early levels (Ambessa, no items).** At levels 1, 2 and 3, with the ranks you really have (level 1: Q1; level 2: Q1 W1 or the order you play; level 3: Q1 W1 E1 or your order), write the number shown for each ability once and for two basic attacks, plus the stats panel (AD, HP, armor, MR, attack speed). Also write each ability's cooldown shown. Format: `Level 2, ranks Q1 W1: AD __, Q edge __, Q slam __, W __, auto __, auto __`. Purpose: checks the low-rank base values (Estimated until now).

**B2. Timing constants.** Pick one champion you know well (Ambessa is fine). With no items, record the stopwatch time (phone) from the moment you press the first ability to the moment the last of Q + Q2 + E + R has landed, doing the fastest realistic combo, 3 times. Also the time for 10 basic attacks at level 9 with the stats panel attack speed shown. Format: `Combo times: 1.9s, 2.1s, 2.0s; 10 autos: 11.4s at attack speed 0.9`. Purpose: replaces the Estimated 0.15s / 0.3s / 1.5s constants.

**B3. Item damage over time.** Liandry's Torment (or the burn item you own most), at level 9, no keystone, dummy at 10,000 HP / 100 MR: cast one ability that hits once, then write every number the item shows, in order, and the time between them (stopwatch), until it stops. Then the same with Unending Despair or Hollow Radiance if you have them (what it deals and how often). Format: `Liandry's: ability __, then ticks __, __, __, ..., each ~__ s, stops after __ s`. Purpose: burn tick size, duration and whether it stacks with repeated hits.

**B4. One CC duration check.** Use any stun you own (Ambessa R's 0.4s stun, or a champion with a 1s+ stun). Record the CC time shown and a stopwatch time; for a champion with CC, write the tooltip CC duration beside it. Purpose: confirms that tooltip CC duration equals real duration.

**B5. Range check.** For two champions, one melee and one ranged (Ambessa and any ranged champion you have): the attack range shown (or the distance you can hit from, in the game's range rings if you can see them) and move speed from the panel. Purpose: confirms CN's range numbers match Global.

**B6. Base stats for champions you play.** For each champion you want accurate first, the stats panel at level 1 and level 15, no items: AD, HP, armor, MR, attack speed, and move speed. This is what exposed the Global-versus-CN differences on Ambessa. Format: `Jax L1: AD __ HP __ armor __ MR __ AS __ MS __; L15: ...`. List your first 5-10 champions; Claude lists which of the other champions have a CN value that looks suspicious.

**B7. Tooltip text for champions you play.** For each champion on the B6 list, paste the passive and all four abilities' tooltip text (ranks shown separately where numbers change by rank). The Ambessa R problem was solved entirely by this text. Claude uses it as the answer key, builds the Verified Kit, and checks it against a Practice Tool combo.

## C. What Claude does without the owner (starts as soon as A is answered)
1. Parse crowd-control durations, shield durations, channel / multi-second damage and DoT text from the CN tooltips for all 144 champions, list what could not be parsed, and add them to the simulator (A2, A5, A6).
2. Range and kiting model from CN attack range and move speed, plus the gap-closer flag from kits (A1), with tests that a ranged champion gets its free hits and a melee champion with a dash does not.
3. Default skill orders (Heuristic) for all champions and the early-level scenario (A3, A4).
4. Item DoT / drain timing from the tooltips, then corrected by B3.
5. Replace the timing constants from B2 when it arrives; until then they stay Estimated and the output says so.
6. Re-run the Ambessa-vs-Garen and Jayce cases when range, CC and levels 1-3 exist; the two expected-fail tests flip to ordinary tests only if the simulator then reproduces the owner's experience.
7. Keep `docs/measured-facts.md`, the tests and `HANDOFF.md` up to date with each step.

## Order of work after the answers
A1 + A2 (range and CC) -> A5 + A6 (shields, multi-second) -> A3 + A4 (early game and skill orders) -> B-data checks -> recommender built on the simulator.

## Owner answers (2026-12-06)
- **A1 agreed.** Range model from attack range and move speed; no kiting after contact.
- **A2 corrected:** CC from different sources or abilities DOES chain, but one CC never adds its duration on top of an active one. Rule (owner's Morgana + Lux example): a new CC of the same kind ends at max(current end, now + its duration). A second 1.5s root landing when 0.5s remains = 2.5s total; landing after the first ended = 3.0s. Applies to stun, root, slow, knock-up and every other CC. Built in the simulator for stun and silence (2026-12-06); other kinds and the CC source list (autos like Nautilus's passive root) follow with the tooltip parse.
- **A3 agreed, with a label:** level 1-3 trades with no minions are an ESTIMATE (minion waves change the real result: minions hitting the enemy champion, or a dive that gets punished).
- **A4:** skill orders: the owner suggests the public sites. Tencent's own data has no skill order (checked the hero files and `hero_rank_list_v2`: no such field), and wrchina.gg is off limits for scraping under our rule (license and robots.txt). Options: the owner reads the order in game (or on a site by hand) for the champions that matter and pastes it, or Claude uses a Heuristic default.
- **A5 agreed, refined:** a shield is consumed before its duration ends if the damage it absorbs reaches its size; otherwise it lasts to the end of its duration.
- **A6 agreed:** multi-second damage spreads evenly over the duration; a channel stops if the owner of the channel is hard-CC'd (displaced or stunned).
- **A4 done (2026-12-06):** owner authorized WildRiftFire, WR-Meta, Wild Rift Core and Wild Legends for skill orders. `pipeline/fetch_skill_orders.py` read WildRiftFire's guide pages (robots.txt allows /guide/, one request per champion, 1.2s apart) and stored only which level takes which ability, for all 144 champions: `pipeline/skill_orders.json` (Heuristic, community guide). Applied as `Champion.skillSchedule`; the engine reads ranks from it. Ambessa keeps the owner's measured order (Q4 W2 E1 at level 9; the guide has W2 E2 by level 9, so the guide and the owner's setup differ). A second site can be added to cross-check.
- **A7 answer:** the simulator's pick is the recommendation, driven by the math; the math has to be right first, which is why every rule is being pinned by tests and Practice Tool data. (No "side by side until validated" gate. Claude still lists what a pick did not simulate, and keeps the rule layer only for legality: boots rules, unique items, class restrictions.)

## Progress 2026-12-06 (range)
- Range model built (A1). Needs from the owner (B5 / A1c): the real attack range of each ranged champion you care about, and corrections to the gap-closer list in `pipeline/champion_ranges.json`.
- First look with range: Jayce vs Garen now shows an early simulated advantage (+0.28 to +0.46 at 1-3 items) but the sim's own item pick is still bruiser items (Goredrinker, Sundered Sky, Terminus). Jinx vs Garen: the simulation picks Trinity Force / Stridebreaker, which is not a marksman build: a sign the marksman math (kit damage, attack-speed and crit items, kiting) is not trustworthy yet. Next diagnosis before any recommender uses the simulator for marksmen.

## Diagnosis: why the simulation picks Trinity / Stridebreaker for Jinx (2026-12-06)
Probe: Jinx level 13 vs Garen level 13 (4 items each), 10s fight.
- With the current rule build (Bloodthirster, Infinity Edge, Lord Dominik's, Rapid Firecannon; 2,012 HP) **Jinx dies at 2.2s** and deals 1,706; with the simulation's pick (Trinity, Stridebreaker, BotRK, Lord Dominik's; 2,745 HP) she lasts 5.4s and deals 4,769. Both lose, so the search keeps whichever loses less. Nothing is "wrong" with the numbers inside the fight: **the objective is wrong for a backline carry.** A naked 1v1 against a melee bruiser rewards HP and punishes the build that wins team fights.
- Cause 1 (objective): a marksman's value is damage over time behind a frontline, not winning a stand-up duel. Needs a decision (A8 below).
- Cause 2 (kit gaps): Jinx has only W and E in the kit. Her Q (rocket launcher / minigun switch: +80 range and 112% damage, or up to +35% attack speed) and R (25 to 250 physical by distance + 25% missing HP) are not modeled. 70 abilities across the roster have damage text the parser skipped, 14 of them on marksmen: `docs/unmodeled-abilities.md` (29 are damage over time / per second, 11 modify basic attacks or attack speed, 9 conditional, 3 form changes, 2 range-based).
- Cause 3 (no kiting, as agreed): after contact the ranged side just trades.

**A8 (owner decision needed): how should a backline carry be evaluated?**
Recommendation: two scenarios, shown and labeled: (1) the duel as today; (2) "protected carry": the carry deals damage for 10 seconds while enemy engage is blocked for the first N seconds (N = 3 by default, Estimated), and the build must survive that enemy's burst once the block ends. Marksmen, mages and enchanters rank builds by scenario 2; fighters and assassins by scenario 1. Needed: agree, or your own rule (for example: carry is attacked only after X seconds, or only 50% of the enemy damage reaches it).
