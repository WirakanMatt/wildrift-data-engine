import type { Champion, Item } from "./types";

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

const WAVE4_6_ITEM_TOOLTIPS: Record<string, string> = {
  blackfire_torch: "Zyra/Brand/Morgana/Rumble/Aurelion Sol/Heimerdinger: burn amplification stacks with Liandry's and Rylai's zone control while plants, pets, and pools keep targets affected.",
  liandrys_torment: "Double-burn mages: percent-health damage extends through long zones and DoT uptime, complementing Blackfire Torch and Rylai's Crystal Scepter.",
  rylais_crystal_scepter: "Zyra/Brand/Morgana and control mages: spell and pet damage slows targets so roots, plants, pools, and burn zones keep connecting.",
  ludens_echo: "Burst mages: stored shots convert the first spell rotation into front-loaded damage for Orianna, Syndra, Ahri, Lux, Annie, Veigar, and Zoe.",
  malignance: "Burst and ultimate mages: repeated ultimate zones lower resistance or add damage during Viktor, Ahri, Annie, Lissandra, and control-mage kill windows; Sylas blocks it.",
  cosmic_drive: "Battlemages: haste and movement speed let Vladimir, Swain, Ryze, Sylas, and Lissandra cast repeatedly while kiting through extended fights.",
  rod_of_ages: "Scaling battlemages: health, mana, and AP stabilize Vladimir, Swain, Ryze, and Lissandra before Deathcap and Void Staff multiply their ratios.",
  bloodletters_curse: "Sustained AP mages: repeated spell damage shreds MR for Swain, Ryze, Vladimir, and Sylas; it is favored over Iceborn on AP battlemages.",
  crown_of_the_shattered_queen: "AP battlemage defense: the damage reduction window lets Vladimir, Swain, Sylas, and Lissandra reach a second rotation before resistances and healing take over.",
  spirit_visage: "Drain mages and tanks: health, MR, and healing amplification improve Vladimir/Swain sustain and preserve the low-health recovery window.",
  kaenic_rookern: "Galio and MR tanks: large magic shielding and MR complement Galio's MR-scaling shield/taunt pattern against AP-heavy threats.",
  abyssal_mask: "Galio and engage tanks: MR, health, and nearby magic-resistance reduction amplify Galio's magic damage while helping allies focus his taunted target.",
  heartsteel: "Solo tanks: health stacking creates the HP base for Sion, Cho'Gath, Mundo, Shen, and tank scaling, but K'Sante prioritizes resist-scaling items first.",
  sunfire_aegis: "Frontline tanks: armor/health and persistent burn reward Amumu, Malphite, Sion, Ornn, and Maokai staying in the enemy formation.",
  iceborn_gauntlet: "Tank control: armor, haste, and the Spellblade slow help tanks hold targets in peel zones; Sylas and AP burst profiles block it.",
  amaranths_twinguard: "Vanguards and wardens: resist scaling multiplies threat-weighted EHP and peel uptime; K'Sante prefers it over pure Warmog health.",
  thornmail: "Armor and anti-heal: punishes attacking carries while preserving tank durability for Rammus, Amumu, Leona, and frontline supports.",
  randuins_omen: "Physical-threat tanking: HP and crit reduction stabilize Rammus, Malphite, Sion, and support frontliners against crit carries.",
  force_of_nature: "Magic-threat tanking: MR and movement speed preserve engage/peel uptime for Galio, Ornn, Maokai, and other vanguards.",
  zekes_convergence: "Tank supports: engage-triggered burn and ally damage amplify turns after Bulwark, especially for Alistar, Leona, Nautilus, and Rell.",
  protectors_vow: "Tank supports: ally-linked damage reduction protects the carry during the same engage window created by Bulwark and Aftershock/Ice Overlord.",
  harmonic_echo: "Enchanters: charge-based bounce healing/shielding gains value from Heal & Shield Power and haste, multiplying Nami, Lulu, Yuumi, and Sona rotations.",
  ardent_censer: "Enchanters: healing or shielding grants the ally attack-speed and adaptive damage, making Lulu, Nami, Janna, and Milio's buffs translate into carry DPS.",
  staff_of_flowing_waters: "Enchanters: heal/shield casts grant allied AP and haste, amplifying spell-heavy carries while preserving Soraka, Karma, and Seraphine utility.",
  redemption: "Support sustain: global/area healing and Heal & Shield Power extend Soraka, Yuumi, Sona, and Nami teamfight impact beyond their basic rotation.",
  imperial_mandate: "Catcher/enchanter control: slowing or immobilizing a target marks it for ally burst, matching Rakan, Senna, Zyra, Lux, and Karma pick setups.",
  echoes_of_helia: "Enchanter combat healing: damage and ally healing generate additional shards, rewarding aggressive Nami, Sona, Karma, and Seraphine spell cycles.",
  warmogs_armor: "Soraka exception: high HP unlocks safe sustain and threshold-based regeneration; other enchanters block Warmog's because Heal & Shield Power and haste are higher-value.",
};

const PATCH_73G_ITEM_TOOLTIPS: Record<string, string> = {
  statikk_shiv: "Energized & ElectroShock: Moving and attacking builds Energized stacks (+7 bonus stacks per attack). Electrospark: Energized attacks fire chain lightning to 3/4/5/6 targets (Lv 1/5/9/13) for 60 magic damage (90 to minions/monsters) and apply on-hit effects to secondary bounce targets.",
  nashors_tooth: "Gnaw: Basic attacks deal 15 (+25% AP) bonus magic damage on-hit.",
  hexoptics_c44: "C44 Calibration: Critical attacks and champion takedowns grant adaptive targeting data, improving follow-up ranged damage and attack cadence.",
  fiendhunter_bolts: "Fiendhunter: Attacks against marked or wounded champions gain bonus physical damage and improve the next critical strike window.",
  yun_tal_wildarrows: "Yun Tal: Critical attacks cause a short bleed and grant attack momentum; the bleed scales with attack damage and can critically strike.",
  whispering_circlet: "Mana Resonance: Grants Heal & Shield Power and converts maximum mana into additional healing and shielding for allies.",
  diadem_of_songs: "Triumph: Evolves from Whispering Circlet, granting bonus mana and an aura that heals nearby allies based on your maximum mana.",
  dusk_and_dawn: "Spellblade: After using an ability, your next attack deals bonus magic damage and heals you; the effect is amplified by ability weaving.",
  blackfire_torch: "Baleful Blaze: Ability damage burns enemies and grants stacking Ability Power while champions remain afflicted.",
  bloodletters_curse: "Vile Decay: Dealing magic damage shreds the target's Magic Resist per stack, up to 30% reduction for your team.",
  bulwark_of_the_mountain: "Soulcast: Gain support income over time; consuming ally charges heals or shields your best partner and empowers the next support trade.",
  black_mist_scythe: "Soulcast: Gain support income over time; adaptive poke and Spellthief charges reward repeated ranged harassment and ward control.",
  talisman_of_ascension: "Soulcast: Gain support income over time; coin pickups and healing or shielding improve ally sustain and team movement windows.",
};

export function getItemKitTooltip(item: Item, champion?: Champion): string {
  const base = PATCH_73G_ITEM_TOOLTIPS[item.id] ?? WAVE1_ITEM_TOOLTIPS[item.id] ?? WAVE2_3_ITEM_TOOLTIPS[item.id] ?? WAVE4_6_ITEM_TOOLTIPS[item.id] ?? item.englishDescription ?? item.description ?? "Item stats and passive interaction.";
  if (!champion) return base;
  if (champion.id === "volibear" && (item.id === "statikk_shiv" || item.id === "nashors_tooth")) {
    return `${base} Volibear synergy: his passive attack-speed ramp and W/E ability weaving keep these on-hit procs active through extended trades.`;
  }
  return `${base} ${champion.name} kit synergy: ${champion.subclass ?? champion.championClass ?? "champion"} patterns benefit when this item's stats and passive align with the current build.`;
}
