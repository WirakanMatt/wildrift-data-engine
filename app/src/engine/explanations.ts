import type { Item } from "./types";

const WAVE1_ITEM_TOOLTIPS: Record<string, string> = {
  dusk_and_dawn: "Jax/Volibear/Irelia: Spellblade is timed with ability weaving; Jax also adds his R passive burst to the double-hit window.",
  trinity_force: "Hybrid divers: Spellblade plus movement, attack speed, and health sustain repeated Q/auto trades.",
  riftmaker: "AP bruisers: extended combat damage amplification and bonus-HP-to-AP scaling improve Volibear/Jax spell and on-hit rotations.",
  black_cleaver: "Aatrox/Renekton/Garen: armor shred raises post-mitigation Q/E damage, spell-vamp healing, and repeated combo uptime.",
  seryldas_grudge: "Drain bruisers: percent armor penetration makes Q and spell-vamp healing scale against armored targets by Slot 3.",
  sundered_sky: "Bruiser sustain: guaranteed first-hit crit adds front-loaded trade damage while HP and haste preserve the next rotation.",
  deaths_dance: "Fighter survivability: delays physical burst so drain healing and second-rotation damage can matter.",
  steraks_gage: "Bruiser survivability: bonus HP and Lifeline protect the low-health window where Last Stand and drain healing peak.",
  guinsoos_rageblade: "Gnar/Shyvana/Xin Zhao: attack-speed stacks amplify on-hit cadence, Hyper-style two-hit procs, and sustained form damage.",
};

const WAVE2_3_ITEM_TOOLTIPS: Record<string, string> = {
  infinity_edge: "Yasuo/Yone/tryndamere/nilah: first crit anchor; their two-item conversion reaches the 100% crit breakpoint and Infinity Edge raises the resulting crit burst.",
  immortal_shieldbow: "Double-crit skirmishers: second crit item supplies a shield and sustain before Death's Dance or Guardian Angel takes the later slot.",
  bloodthirster: "Crit carries and Nilah: second crit option adds lifesteal and a larger low-health recovery window without exceeding the two-item crit cap.",
  youmuus_ghostblade: "AD assassins and Shadow Kayn: lethality and movement speed make the first dash/stealth hit land before the target can armor-stack.",
  opportunity: "Shadow Kayn/Zed/Talon: lethality and out-of-combat movement turn a flank into a short, front-loaded execute rotation.",
  duskblade_of_draktharr: "AD assassins: lethality amplifies isolated target burst after Zed, Kha'Zix, Rengar, or Talon reaches the backline.",
  seryldas_grudge: "Assassins, Jayce, and Ezreal: percent armor penetration keeps lethality/Muramana spell damage effective against armor while the slow confirms the follow-up.",
  edge_of_night: "AD assassins and artillery casters: spell shield protects the entry or Shock poke setup long enough to complete the penetration burst.",
  infinity_orb: "AP assassins: magic penetration and execute pressure amplify Akali, Fizz, Evelynn, Ekko, Diana, and Kassadin's one-rotation finish.",
  lich_bane: "Melee AP assassins: Spellblade converts a dash or empowered auto into a second burst layer after Akali, Ekko, Fizz, or Diana casts.",
  rabadons_deathcap: "AP assassins and AP skirmishers: multiplies hybrid/AP ability ratios after Infinity Orb or Lich Bane establishes the penetration and proc core.",
  void_staff: "AP burst and sustained AP: percent magic penetration preserves spell damage against MR; Gwen/Lillia/Diana can instead pivot to Riftmaker for extended fights.",
  riftmaker: "Gwen/Lillia/Diana and Kai'Sa hybrid: sustained damage and omnivamp reward long fights, while hybrid AP keeps their repeated spell/on-hit patterns scaling.",
  muramana: "Jayce/Ezreal/Varus/Smolder/Corki: mana conversion adds Shock and spell-weaving damage to long-range poke before percent penetration finishes the target.",
  spear_of_shojin: "Smolder only: haste and ability damage accelerate Q stack farming and empowered spell rotations; it is intentionally blocked on Jayce and attack-speed marksmen.",
  blade_of_the_ruined_king: "Kai'Sa/Vayne/Varus/Kalista/Twitch/Ashe: percent-health on-hit damage starts the shred/sustain pattern that Terminus and Runaan's multiply across targets.",
  terminus: "On-hit hypercarries: repeated attacks build mixed armor/MR shred and penetration, letting Vayne/Kai'Sa/Varus sustain damage into frontliners.",
  runaans_hurricane: "Vayne/Kai'Sa/Varus and crit carries: additional bolts spread on-hit, shred, and multi-target proc effects while preserving the carry's primary target damage.",
  guinsoos_rageblade: "On-hit marksmen: attack-speed stacks raise Terminus, Blade, and passive-proc cadence; Patch 7.3g's 25% AS adjustment is reflected in the lower priority than core pen.",
  lord_dominiks_regards: "Jayce and crit marksmen: percent armor penetration converts Muramana Shock or crit autos into reliable damage against high-HP armor targets.",
  essence_reaver: "Caster marksmen: ability haste and crit sustain Lucian, Jhin, Ezreal, and spell-weaving rotations between autos.",
};

export function getItemKitTooltip(item: Item): string {
  return WAVE1_ITEM_TOOLTIPS[item.id] ?? WAVE2_3_ITEM_TOOLTIPS[item.id] ?? item.englishDescription ?? item.description ?? "Item stats and passive interaction.";
}
