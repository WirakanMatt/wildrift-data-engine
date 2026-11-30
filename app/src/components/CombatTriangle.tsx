import { useMemo, useState, type KeyboardEvent } from "react";
import type { Champion, ChampionSubclass } from "../engine/types";
import { GameIcon } from "./GameIcon";

export type EnemyComposition =
  | "Balanced"
  | "HeavyFrontline"
  | "DiveAssassin"
  | "PokeKite";

export interface CombatTriangleProps {
  champions: Champion[];
  selectedChampion: Champion;
  onSelectChampion: (championId: string) => void;
  enemyComposition: EnemyComposition;
  onChangeEnemyComposition: (comp: EnemyComposition) => void;
}

type TerritoryId =
  | "frontline"
  | "burstMobility"
  | "rangedSustain"
  | "forceMultiplier"
  | "ruleBenders";

interface SubclassMeta {
  id: ChampionSubclass;
  territory: TerritoryId;
  tagline: string;
  x: number;
  y: number;
  w: number;
  h: number;
  macroAdvantage: string;
  intraClassNuance: string;
  slot12Core: string;
  slot3PlusScaling: string;
  trapItems: string[];
}

const TERRITORY_META: Record<
  TerritoryId,
  {
    title: string;
    shortLabel: string;
    subtitle: string;
    accent: string;
    fill: string;
    stroke: string;
    x: number;
    y: number;
    w: number;
    h: number;
    labelX: number;
    labelY: number;
  }
> = {
  frontline: {
    title: "FRONTLINE DURABILITY",
    shortLabel: "Frontline Durability",
    subtitle: "Tank · Fighter",
    accent: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.08)",
    stroke: "rgba(245, 158, 11, 0.45)",
    x: 260,
    y: 12,
    w: 500,
    h: 192,
    labelX: 510,
    labelY: 36,
  },
  rangedSustain: {
    title: "RANGED SUSTAINED DMG",
    shortLabel: "Ranged Sustained Dmg",
    subtitle: "Marksman · Mage",
    accent: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.08)",
    stroke: "rgba(56, 189, 248, 0.45)",
    x: 16,
    y: 348,
    w: 432,
    h: 202,
    labelX: 232,
    labelY: 372,
  },
  burstMobility: {
    title: "BURST MOBILITY",
    shortLabel: "Burst Mobility",
    subtitle: "Slayer",
    accent: "#f43f5e",
    fill: "rgba(244, 63, 94, 0.08)",
    stroke: "rgba(244, 63, 94, 0.45)",
    x: 642,
    y: 348,
    w: 402,
    h: 202,
    labelX: 843,
    labelY: 372,
  },
  forceMultiplier: {
    title: "FORCE MULTIPLIER",
    shortLabel: "Force Multiplier",
    subtitle: "Controller",
    accent: "#a855f7",
    fill: "rgba(168, 85, 247, 0.09)",
    stroke: "rgba(168, 85, 247, 0.45)",
    x: 315,
    y: 224,
    w: 390,
    h: 110,
    labelX: 510,
    labelY: 248,
  },
  ruleBenders: {
    title: "RULE-BENDERS",
    shortLabel: "Rule-Benders",
    subtitle: "Specialist",
    accent: "#14b8a6",
    fill: "rgba(20, 184, 166, 0.09)",
    stroke: "rgba(20, 184, 166, 0.45)",
    x: 794,
    y: 58,
    w: 250,
    h: 146,
    labelX: 919,
    labelY: 84,
  },
};

const SUBCLASS_DATA: Record<ChampionSubclass, SubclassMeta> = {
  Juggernaut: {
    id: "Juggernaut",
    territory: "frontline",
    tagline: "Heavy Brawl · Low Mobility",
    x: 386,
    y: 82,
    w: 214,
    h: 52,
    macroAdvantage:
      "Frontline Durability BEATS Burst Mobility: Juggernauts soak the initial Slayer burst rotation and win extended melee brawls through raw base stats, sustain, and HP-scaled damage.",
    intraClassNuance:
      "Within melee skirmishes, Juggernauts out-stat Divers, Assassins, Skirmishers, and Vanguards in close-quarters 1v1s once they close the gap—their main weakness is extreme-range kiting.",
    slot12Core:
      "Trinity Force, Dusk and Dawn, or Black Cleaver (+550 HP & +25 Ability Haste by Item 3) so you stick to targets and survive mid-game skirmishes.",
    slot3PlusScaling:
      "Amaranth's Twinguard, Sterak's Gage, Overlord's Bloodmail, Warmog's Armor, and Chainlaced Crushers / Armored Advance for Tenacity & EHP.",
    trapItems: [
      "Crit/Marksman items (Stormrazor, Infinity Edge, Phantom Dancer)",
      "Pure Lethality (Youmuu's, Duskblade, Collector)",
      "Armorcrusher / Gunmetal Greaves",
    ],
  },
  Diver: {
    id: "Diver",
    territory: "frontline",
    tagline: "Gap-Close & Lock Backline",
    x: 634,
    y: 82,
    w: 214,
    h: 52,
    macroAdvantage:
      "Frontline Durability BEATS Burst Mobility while also threatening backlines: Divers pack multi-dash engage plus enough bruiser EHP to survive focus fire long enough to lock down carries.",
    intraClassNuance:
      "Divers bypass frontline screens to punish immobile Marksmen, Artillery mages, and Enchanters—but struggle into Juggernauts who want a stationary brawl or Wardens who interrupt dashes.",
    slot12Core:
      "Eclipse, Trinity Force, or Sundered Sky paired with Black Cleaver or Spear of Shojin for burst-plus-haste backline dive.",
    slot3PlusScaling:
      "Death's Dance, Sterak's Gage, Maw of Malmortius, or Guardian Angel to survive the counter-collapse after diving.",
    trapItems: [
      "Glass-cannon Crit items (Infinity Edge, Runaan's, Rapid Firecannon)",
      "Zero-HP pure tank rushes that lack backline kill threat",
    ],
  },
  Vanguard: {
    id: "Vanguard",
    territory: "frontline",
    tagline: "Hard Engage & Crowd Control",
    x: 386,
    y: 156,
    w: 214,
    h: 52,
    macroAdvantage:
      "Frontline Durability BEATS Burst Mobility: Vanguards dictate fight timing with hard CC chains that stop Assassins and Skirmishers before they can reset or kite.",
    intraClassNuance:
      "Vanguards catch Assassins, Skirmishers, and immobile Catchers on engage windows—but get melted by sustained DPS Marksmen, true/% HP duelists, and Battlemage zone shred.",
    slot12Core:
      "Heartsteel, Sunfire Aegis, or Iceborn Gauntlet + Dawnshroud / Zeke's Convergence for early engage impact and resist-scaled base damage.",
    slot3PlusScaling:
      "Amaranth's Twinguard, Thornmail, Randuin's Omen, Kaenic Rookern, or Abyssal Mask tailored to the fed enemy damage type.",
    trapItems: [
      "Pure AP glass-cannon items (Rabadon's, Void Staff, Infinity Orb)",
      "Slot 1 Amaranth's Twinguard before building base bonus resists/HP",
    ],
  },
  Warden: {
    id: "Warden",
    territory: "frontline",
    tagline: "Peel & Frontline Protection",
    x: 634,
    y: 156,
    w: 214,
    h: 52,
    macroAdvantage:
      "Frontline Durability BEATS Burst Mobility: Wardens are the ultimate anti-dive anchor, neutralizing Assassins, Divers, and Skirmishers trying to reach your backline.",
    intraClassNuance:
      "Wardens shut down all-in melee threats with counter-CC and shields, and bonus-resist scalers (like K'Sante) convert tank stats directly into combo burst—though Artillery poke wears them down pre-fight.",
    slot12Core:
      "Iceborn Gauntlet, Sunfire Aegis, or Frozen Heart / Zeke's Convergence for peel slow zones, haste, and early armor/HP.",
    slot3PlusScaling:
      "Amaranth's Twinguard, Thornmail, Dawnshroud, Abyssal Mask, or Gargoyle Stoneplate to amplify bonus-resist scalings and anti-burst EHP.",
    trapItems: [
      "Pure damage AD/AP carry items with zero resists",
      "Ignoring Tenacity/MR vs heavy AP poke comps",
    ],
  },
  Skirmisher: {
    id: "Skirmisher",
    territory: "burstMobility",
    tagline: "Sustained Duelist · Tank Shredder",
    x: 843,
    y: 424,
    w: 266,
    h: 52,
    macroAdvantage:
      "Burst Mobility BEATS Ranged Sustained Dmg on flanks while breaking the macro triangle against pure tanks via sustained true damage, % HP procs, and defensive parry tools.",
    intraClassNuance:
      "Unlike Assassins, Skirmishers beat Vanguards and Juggernauts in side-lane duels while still running down Marksmen and Artillery—though hard-CC Wardens and heavy-peel Vanguards can lock them down in 5v5s.",
    slot12Core:
      "Trinity Force, Dusk and Dawn, or Blade of the Ruined King (or Infinity Edge / Immortal Shieldbow for crit skirmishers like Yasuo/Yone).",
    slot3PlusScaling:
      "Terminus / Black Cleaver for armor shred vs frontliners, Riftmaker / Nashor's Tooth for AP-hybrid duelists, plus Death's Dance or Sterak's.",
    trapItems: [
      "Terminus or Lord Dominik's rushed in Slot 1 before a Sheen/attack-speed core",
      "Forcing Crit items on non-crit bruiser Skirmishers (Jax, Fiora, Riven)",
    ],
  },
  Assassin: {
    id: "Assassin",
    territory: "burstMobility",
    tagline: "Infiltrate & Delete Squishies",
    x: 843,
    y: 498,
    w: 266,
    h: 52,
    macroAdvantage:
      "Burst Mobility BEATS Ranged Sustained Dmg: Assassins exploit fog, flanks, and mobility gaps to delete Marksmen, Artillery, Burst mages, and Enchanters in one rotation.",
    intraClassNuance:
      "Assassins dominate isolated squishy targets before sustained DPS ramps up, but bounce off high-EHP Juggernauts, Vanguard CC chains, Warden peel, and Enchanter anti-burst shields.",
    slot12Core:
      "Youmuu's Ghostblade, Duskblade of Draktharr, or Eclipse (AD) / Lich Bane or Luden's Echo + Spellslinger's Shoes (AP) for early flat pen spikes.",
    slot3PlusScaling:
      "Serylda's Grudge / Void Staff + Infinity Orb + Edge of Night or Zhonya's Hourglass for target access and late-game resist punch-through.",
    trapItems: [
      "Slow scaling tank items or double % Pen items (Serylda's + LDR)",
      "Pure attack-speed crit builds on spell-reliant assassins",
    ],
  },
  Marksman: {
    id: "Marksman",
    territory: "rangedSustain",
    tagline: "Sustained Physical Auto DPS",
    x: 124,
    y: 424,
    w: 196,
    h: 52,
    macroAdvantage:
      "Ranged Sustained Dmg BEATS Frontline Durability: Marksmen outrange melee frontliners and melt Vanguards, Juggernauts, Wardens, and Catchers with continuous crit and % armor pen DPS.",
    intraClassNuance:
      "Marksmen are the primary insurance policy against Heavy Frontline drafts, but require positioning and Enchanter/Warden peel to survive Assassins, Divers, and Burst mages.",
    slot12Core:
      "Bloodthirster, Stormrazor, Essence Reaver, or Trinity Force + Gunmetal Greaves for lane trading, attack speed, and 25%+ Crit tempo.",
    slot3PlusScaling:
      "Infinity Edge + Mortal Reminder / Lord Dominik's Regards + Phantom Dancer / Rapid Firecannon / Immortal Shieldbow.",
    trapItems: [
      "Rushing % Armor Pen (LDR / Mortal Reminder / Terminus) in Slot 1",
      "Stacking two Last Whisper items (LDR + Mortal Reminder + Terminus)",
    ],
  },
  Burst: {
    id: "Burst",
    territory: "rangedSustain",
    tagline: "One-Combo Magic Deletion",
    x: 340,
    y: 424,
    w: 196,
    h: 52,
    macroAdvantage:
      "Ranged Sustained Dmg threats punish immobile targets, while Burst mages bridge into pick power—deleting Marksmen, Enchanters, and fragile Artillery mages in one spell rotation.",
    intraClassNuance:
      "Burst mages punish squishes who step into mid-range combo threat, though Assassins can out-tempo their cooldowns and Enchanter shields/resists blunt one-rotation kills.",
    slot12Core:
      "Luden's Echo, Lich Bane, or Malignance + Spellslinger's Shoes for flat Magic Pen and immediate Slot 1–2 kill thresholds.",
    slot3PlusScaling:
      "Infinity Orb, Rabadon's Deathcap, Void Staff / Cryptbloom, and Zhonya's Hourglass / Banshee's Veil vs dive.",
    trapItems: [
      "Rushing Rabadon's Deathcap or Void Staff in Slot 1 before flat AP/Mana/Pen",
      "Low-AP support items on primary carry burst mages",
    ],
  },
  Battlemage: {
    id: "Battlemage",
    territory: "rangedSustain",
    tagline: "Zone Control & Sustain Shred",
    x: 124,
    y: 498,
    w: 196,
    h: 52,
    macroAdvantage:
      "Ranged Sustained Dmg BEATS Frontline Durability: Battlemages combine HP/sustain with continuous AoE magic DPS to shred Vanguards and Juggernauts who step into their zone.",
    intraClassNuance:
      "Key intra-class counter inside the Ranged corner: Battlemages (e.g., Rumble, Swain) beat Artillery mages by absorbing long-range poke with HP/sustain, zoning mid-range objectives, and punishing immobile siegers once in range.",
    slot12Core:
      "Rod of Ages, Riftmaker, Liandry's Torment, or Cosmic Drive for durable AP + HP + Ability Haste in extended mid-range fights.",
    slot3PlusScaling:
      "Bloodletter's Curse (team MR shred), Rabadon's Deathcap, Zhonya's Hourglass, and Amaranth's / Spirit Visage when frontlining.",
    trapItems: [
      "Pure glass-cannon flat-pen builds with zero bonus HP vs bruisers",
      "Tank armor items (Thornmail/Iceborn) in Slots 1–2 before AP cores",
    ],
  },
  Artillery: {
    id: "Artillery",
    territory: "rangedSustain",
    tagline: "Extreme-Range Poke & Siege",
    x: 340,
    y: 498,
    w: 196,
    h: 52,
    macroAdvantage:
      "Ranged Sustained Dmg BEATS Frontline Durability: Artillery mages chip down Juggernauts, Vanguards, Wardens, and Catchers from off-screen before an engage can ever start.",
    intraClassNuance:
      "Artillery dominates low-mobility frontlines during siege and dragon setups, but gets countered inside the Ranged corner by Battlemages (who soak poke and out-sustain) and flanked by Assassins, Divers, and Skirmishers.",
    slot12Core:
      "Luden's Echo, Blackfire Torch, or Archangel's Staff + Spellslinger's Shoes for mana sustain, haste, and long-range poke amplification.",
    slot3PlusScaling:
      "Horizon Focus, Rabadon's Deathcap, Void Staff / Cryptbloom, and Banshee's Veil / Zhonya's Hourglass against flankers.",
    trapItems: [
      "Melee-range bruiser/spellblade items (Dusk and Dawn, Riftmaker)",
      "Skipping mana/haste cores for early Void Staff",
    ],
  },
  Enchanter: {
    id: "Enchanter",
    territory: "forceMultiplier",
    tagline: "Shields, Heals & Carry Buffs",
    x: 414,
    y: 296,
    w: 178,
    h: 50,
    macroAdvantage:
      "Force Multiplier Hub: Enchanters bend the macro triangle by empowering your Ranged Sustained Dmg carries so Assassins, Divers, and Burst mages fail their one-shot thresholds.",
    intraClassNuance:
      "Enchanters directly neutralize Dive/Burst execution windows with reactive shields, heals, and exhaust/peel—but remain fragile against long-range Catcher hooks, Artillery poke, and chained Assassin flanks.",
    slot12Core:
      "Harmonic Echo, Echoes of Helia, or Whispering Circlet / Diadem of Songs + Crimson Lucidity for early Heal & Shield Power + Haste.",
    slot3PlusScaling:
      "Ardent Censer, Staff of Flowing Waters, Redemption, and Locket of the Iron Solari to multiply ADC/team DPS and survive dive.",
    trapItems: [
      "Void Staff, Infinity Orb, or Riftmaker instead of H&S Power cores",
      "Rushing Rabadon's Deathcap before Slots 5–6",
    ],
  },
  Catcher: {
    id: "Catcher",
    territory: "forceMultiplier",
    tagline: "Long-Range Hooks & Pick Setup",
    x: 606,
    y: 296,
    w: 178,
    h: 50,
    macroAdvantage:
      "Force Multiplier Hub: Catchers create instant 5v4 picks on mispositioned Artillery mages, Marksmen, and Enchanters before full teamfights break out.",
    intraClassNuance:
      "Catchers punish immobile backliners and squishies overstepping for vision, yet get countered when hooking a Vanguard/Marksman frontline or facing heavy Artillery siege that outranges their pick radius.",
    slot12Core:
      "Zeke's Convergence, Imperial Mandate, or Dawnshroud + Crimson Lucidity / Chainlaced Crushers for pick cooldowns and skirmish survivability.",
    slot3PlusScaling:
      "Locket of the Iron Solari, Knight's Vow, Dead Man's Plate, or Amaranth's Twinguard to survive follow-up collapses.",
    trapItems: [
      "Selfish pure-carry items that delay team utility & CDR",
      "Zero-resist builds when acting as primary pick frontline",
    ],
  },
  Specialist: {
    id: "Specialist",
    territory: "ruleBenders",
    tagline: "Unconventional / Hybrid Kits",
    x: 919,
    y: 152,
    w: 222,
    h: 56,
    macroAdvantage:
      "Rule-Benders Satellite: Specialists warp standard triangle rules with unconventional zone control, % max-HP scaling, or ranged-to-melee form swaps that punish Juggernauts, Vanguards, and Divers.",
    intraClassNuance:
      "Specialists deny predictable engage patterns from Juggernauts, Vanguards, and Divers via terrain, transform kits, or true/% HP scaling—always inspect the specific champion's ability scalings to align itemization.",
    slot12Core:
      "Tailor to kit scaling: Trinity Force / Black Cleaver for AD hybrids (Gnar), Heartsteel / Sunfire for HP-scaling tanks (Cho'Gath), or AP cores for zone specialists.",
    slot3PlusScaling:
      "Amaranth's Twinguard, Sterak's Gage, or Rabadon's / Void Staff depending on whether your kit scales with AD, AP, or bonus HP.",
    trapItems: [
      "Cookie-cutter builds that ignore the champion's actual ability ratios",
      "Splitting physical & magic % penetration items",
    ],
  },
};

const ALL_SUBCLASSES: ChampionSubclass[] = [
  "Juggernaut",
  "Diver",
  "Vanguard",
  "Warden",
  "Skirmisher",
  "Assassin",
  "Marksman",
  "Burst",
  "Battlemage",
  "Artillery",
  "Enchanter",
  "Catcher",
  "Specialist",
];

const SUBCLASS_BEATS: Record<ChampionSubclass, ChampionSubclass[]> = {
  Battlemage: ["Artillery", "Vanguard", "Juggernaut"],
  Skirmisher: ["Vanguard", "Juggernaut", "Marksman", "Artillery"],
  Diver: ["Marksman", "Artillery", "Enchanter"],
  Juggernaut: ["Assassin", "Skirmisher", "Diver", "Vanguard"],
  Vanguard: ["Assassin", "Skirmisher", "Catcher"],
  Warden: ["Assassin", "Diver", "Skirmisher"],
  Assassin: ["Marksman", "Artillery", "Burst", "Enchanter"],
  Marksman: ["Vanguard", "Juggernaut", "Warden", "Catcher"],
  Burst: ["Marksman", "Enchanter", "Artillery"],
  Artillery: ["Juggernaut", "Vanguard", "Warden", "Catcher"],
  Enchanter: ["Assassin", "Diver", "Burst"],
  Catcher: ["Artillery", "Marksman", "Enchanter"],
  Specialist: ["Juggernaut", "Vanguard", "Diver"],
};

const COUNTER_MECHANICS: Record<
  ChampionSubclass,
  Partial<Record<ChampionSubclass, string>>
> = {
  Battlemage: {
    Artillery:
      "Absorbs long-range poke with HP/sustain and zones immobile siegers out of mid-range objectives.",
    Vanguard:
      "Melts engage tanks who step into spell range with sustained AoE magic DPS and burn.",
    Juggernaut:
      "Zones choke points and melts slow frontliners with sustained spell burn and kiting.",
  },
  Skirmisher: {
    Vanguard:
      "Shreds engage tanks in extended fights with true damage, % max-HP hits, and mobility to dodge CC.",
    Juggernaut:
      "Out-duels in extended melee via true damage, % max-HP hits, and mobility.",
    Marksman:
      "Closes the gap with multi-dash mobility and parries or outsustains auto-attacks in 1v1s.",
    Artillery:
      "Flanks past frontline screens and dashes through skillshots to run down immobile siegers.",
  },
  Diver: {
    Marksman:
      "Gap-closes onto the backline with bruiser EHP to survive focus fire and lock down carries.",
    Artillery:
      "Bypasses siege poke with hard engage dashes and forces close-range brawls.",
    Enchanter:
      "Collapses onto squishy supports with multi-dash dive before shields and heals stabilize the fight.",
  },
  Juggernaut: {
    Assassin:
      "Soaks the initial burst rotation with high base HP/resists and wins the counter-brawl.",
    Skirmisher:
      "Punishes short melee brawls with superior base stats, sustain, and heavy close-quarters damage.",
    Diver:
      "Out-stats divers who commit into melee range, turning their engage into a losing stat-check.",
    Vanguard:
      "Out-trades engage tanks in sustained melee and uses their frontline engage as a free gap-closer.",
  },
  Vanguard: {
    Assassin:
      "Interrupts flank engages with instant hard CC chains, locking down assassins before they escape.",
    Skirmisher:
      "Locks down slippery duelists in 5v5s with AoE crowd control so carries can focus them.",
    Catcher:
      "Turns enemy hook attempts into free teamfight engages by absorbing the pick and counter-initiating.",
  },
  Warden: {
    Assassin:
      "Neutralizes burst dives with reactive peel, shields, and counter-CC to protect carries.",
    Diver:
      "Halts backline dive dashes mid-flight and denies follow-up damage with heavy peel.",
    Skirmisher:
      "Denies sustained melee DPS windows with displacement, slows, and tanky frontline disruption.",
  },
  Assassin: {
    Marksman:
      "Exploits fog and flanks to delete squishy carries in one rotation before sustained DPS ramps up.",
    Artillery:
      "Bypasses extreme-range poke with stealth/blinks and punishes immobile mages in isolation.",
    Burst:
      "Out-tempos mage cooldowns with higher mobility and lethal single-target burst.",
    Enchanter:
      "Deletes fragile supports from fog before they can cast protective shields or ultimates.",
  },
  Marksman: {
    Vanguard:
      "Kites engage tanks after their initial CC and melts armor/HP pools with sustained crit DPS.",
    Juggernaut:
      "Kites low-mobility melee range and shreds high HP pools with sustained % HP / Crit DPS.",
    Warden:
      "Outranges peel zones and chips through frontline resists with continuous auto-attack DPS.",
    Catcher:
      "Punishes missed hooks with relentless ranged DPS and outscales pick-oriented supports.",
  },
  Burst: {
    Marksman:
      "Deletes squishy carries in a single mid-range spell combo before they can lifesteal or kite.",
    Enchanter:
      "Overwhelms single-target healing/shields with sudden AoE or one-rotation magic burst.",
    Artillery:
      "Punishes immobile poke mages who step into mid-range with faster, lethal spell combos.",
  },
  Artillery: {
    Juggernaut:
      "Chips down low-mobility melee frontliners from off-screen before they can ever close the gap.",
    Vanguard:
      "Pokes engage tanks below safe initiation thresholds before a teamfight can start.",
    Warden:
      "Wears down static peel tanks from outside their counter-CC and protection range.",
    Catcher:
      "Outranges hook/pick radius and forces catchers off vision control with long-range siege.",
  },
  Enchanter: {
    Assassin:
      "Denies one-shot burst thresholds with reactive shields, heals, polymorphs, and exhaust/peel.",
    Diver:
      "Keeps priority carries alive through the initial dive rotation until the diver is focused down.",
    Burst:
      "Blunts one-combo magic deletion with timely shields, magic resist buffs, and sustain.",
  },
  Catcher: {
    Artillery:
      "Punishes immobile long-range mages with surprise hooks and fog-of-war pick setups.",
    Marksman:
      "Catches mispositioned carries with long-range displacement for instant 5v4 picks.",
    Enchanter:
      "Isolates fragile supports overstepping for wards before they can peel or heal.",
  },
  Specialist: {
    Juggernaut:
      "Warps standard melee rules with terrain, % max-HP scaling, or ranged-to-melee kiting.",
    Vanguard:
      "Disrupts predictable hard-engage patterns with unconventional zone control and hybrid kits.",
    Diver:
      "Denies clean backline dive angles with unique anti-engage tools and unconventional scaling.",
  },
};

function getCounterMechanic(
  attacker: ChampionSubclass,
  defender: ChampionSubclass
): string {
  return (
    COUNTER_MECHANICS[attacker]?.[defender] ??
    `${attacker} exploits ${defender}'s structural weaknesses in draft and teamfight positioning.`
  );
}

interface SubclassMatchupCardProps {
  subclass: ChampionSubclass;
  mechanic: string;
  variant: "counteredBy" | "beats";
  champions: Champion[];
  selectedChampionId: string;
  onInspectSubclass: (sub: ChampionSubclass) => void;
  onSelectChampion: (championId: string) => void;
}

function SubclassMatchupCard({
  subclass,
  mechanic,
  variant,
  champions,
  selectedChampionId,
  onInspectSubclass,
  onSelectChampion,
}: SubclassMatchupCardProps) {
  const meta = SUBCLASS_DATA[subclass];
  const territory = TERRITORY_META[meta.territory];
  const accentBorder =
    variant === "counteredBy"
      ? "rgba(239, 68, 68, 0.35)"
      : "rgba(34, 197, 94, 0.35)";

  return (
    <div
      style={{
        background: "#1e293b",
        border: `1px solid ${accentBorder}`,
        borderRadius: 8,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 7,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => onInspectSubclass(subclass)}
          title={`Inspect ${subclass} in Combat Triangle`}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            minHeight: "auto",
            cursor: "pointer",
            fontSize: 13.5,
            fontWeight: 700,
            color: "#f8fafc",
            textAlign: "left",
          }}
        >
          {subclass}
        </button>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "2px 8px",
            borderRadius: 999,
            background: territory.fill,
            border: `1px solid ${territory.accent}`,
            color: territory.accent,
          }}
        >
          {subclass} · {territory.shortLabel}
        </span>
      </div>

      <div style={{ fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.45 }}>
        {mechanic}
      </div>

      {champions.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 5,
            paddingTop: 2,
          }}
        >
          {champions.map((champ) => {
            const isSelected = champ.id === selectedChampionId;
            return (
              <button
                key={champ.id}
                type="button"
                onClick={() => onSelectChampion(champ.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 8px 2px 3px",
                  minHeight: 26,
                  borderRadius: 999,
                  fontSize: 11.5,
                  cursor: "pointer",
                  background: isSelected ? "#0369a1" : "#0f172a",
                  borderColor: isSelected ? "#38bdf8" : "#475569",
                  color: isSelected ? "#f8fafc" : "#cbd5e1",
                  fontWeight: isSelected ? 700 : 500,
                }}
              >
                <GameIcon
                  src={champ.avatar}
                  alt={champ.name}
                  size={18}
                  rounded="full"
                  accent={isSelected ? "#38bdf8" : "#475569"}
                />
                <span>{champ.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const ENEMY_COMP_OPTIONS: Array<{
  id: EnemyComposition;
  label: string;
  shortNote: string;
}> = [
  {
    id: "Balanced",
    label: "Balanced",
    shortNote: "Baseline EHP, Burst & Sustained DPS weights",
  },
  {
    id: "PokeKite",
    label: "Poke / Kite",
    shortNote: "+EHP & +Tenacity priority for Juggernauts/Vanguards",
  },
  {
    id: "DiveAssassin",
    label: "Dive / Assassin",
    shortNote: "+Peel, +Heal/Shield & +EHP for Wardens/Enchanters",
  },
  {
    id: "HeavyFrontline",
    label: "Heavy Frontline",
    shortNote: "+Sustained DPS & +% Pen/Shred for Skirmishers/Battlemages",
  },
];

const MACRO_TRIANGLE_EDGES: Array<{
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  badgeX: number;
  badgeY: number;
  badgeWidth: number;
  label: string;
  color: string;
}> = [
  {
    id: "frontline-beats-mobility",
    x1: 720,
    y1: 204,
    x2: 830,
    y2: 348,
    badgeX: 826,
    badgeY: 274,
    badgeWidth: 216,
    label: "BEATS · OUTLASTS & LOCKS",
    color: "#f59e0b",
  },
  {
    id: "mobility-beats-ranged",
    x1: 642,
    y1: 468,
    x2: 448,
    y2: 468,
    badgeX: 545,
    badgeY: 432,
    badgeWidth: 220,
    label: "BEATS · BYPASSES & DELETES",
    color: "#f43f5e",
  },
  {
    id: "ranged-beats-frontline",
    x1: 185,
    y1: 348,
    x2: 285,
    y2: 204,
    badgeX: 196,
    badgeY: 274,
    badgeWidth: 220,
    label: "BEATS · OUTRANGES & SHREDS",
    color: "#38bdf8",
  },
];

function clipToRectEdge(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  dirX: number,
  dirY: number
): { x: number; y: number } {
  const absX = Math.abs(dirX);
  const absY = Math.abs(dirY);
  const sx = absX > 1e-4 ? halfW / absX : Number.POSITIVE_INFINITY;
  const sy = absY > 1e-4 ? halfH / absY : Number.POSITIVE_INFINITY;
  const scale = Math.min(sx, sy);
  return {
    x: cx + dirX * scale,
    y: cy + dirY * scale,
  };
}

function buildCurvedArrowPath(
  from: SubclassMeta,
  to: SubclassMeta,
  curveSign: number,
  offsetMag: number
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;
  const midX = (from.x + to.x) / 2 + nx * offsetMag * curveSign;
  const midY = (from.y + to.y) / 2 + ny * offsetMag * curveSign;

  const start = clipToRectEdge(
    from.x,
    from.y,
    from.w / 2 + 3,
    from.h / 2 + 3,
    midX - from.x,
    midY - from.y
  );
  const end = clipToRectEdge(
    to.x,
    to.y,
    to.w / 2 + 5,
    to.h / 2 + 5,
    midX - to.x,
    midY - to.y
  );

  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export function CombatTriangle({
  champions,
  selectedChampion,
  onSelectChampion,
  enemyComposition,
  onChangeEnemyComposition,
}: CombatTriangleProps) {
  const [prevChampId, setPrevChampId] = useState<string>(selectedChampion.id);
  const [inspectedSubclass, setInspectedSubclass] = useState<ChampionSubclass>(
    selectedChampion.subclass ?? "Juggernaut"
  );

  if (selectedChampion.id !== prevChampId) {
    setPrevChampId(selectedChampion.id);
    if (selectedChampion.subclass) {
      setInspectedSubclass(selectedChampion.subclass);
    }
  }

  const activeSubclass: ChampionSubclass = inspectedSubclass;
  const activeMeta = SUBCLASS_DATA[activeSubclass];
  const activeTerritory = TERRITORY_META[activeMeta.territory];

  const beatsList = SUBCLASS_BEATS[activeSubclass];
  const beatsSet = useMemo(() => new Set(beatsList), [beatsList]);

  const vulnerableToList = useMemo(
    () =>
      ALL_SUBCLASSES.filter(
        (sub) => sub !== activeSubclass && SUBCLASS_BEATS[sub].includes(activeSubclass)
      ),
    [activeSubclass]
  );
  const vulnerableSet = useMemo(() => new Set(vulnerableToList), [vulnerableToList]);

  const championsBySubclass = useMemo(() => {
    const map = new Map<ChampionSubclass, Champion[]>();
    for (const sub of ALL_SUBCLASSES) {
      map.set(sub, []);
    }
    for (const champ of champions) {
      const sub = champ.subclass;
      if (sub && map.has(sub)) {
        map.get(sub)!.push(champ);
      }
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [champions]);

  const activeChampions = championsBySubclass.get(activeSubclass) ?? [];

  function handleNodeKeyDown(e: KeyboardEvent<SVGGElement>, sub: ChampionSubclass) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setInspectedSubclass(sub);
    }
  }

  return (
    <div className="combat-triangle-layout">
      <div className="combat-triangle-top-grid">
        <div
          style={{
            width: "100%",
            maxWidth: "100%",
            background: "#0f172a",
            border: "1px solid #334155",
            borderRadius: 10,
            padding: 14,
            boxSizing: "border-box",
          }}
        >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            marginBottom: 10,
          }}
        >
          <div style={{ fontSize: 13.5, color: "#cbd5e1" }}>
            Inspecting{" "}
            <strong style={{ color: activeTerritory.accent }}>{activeSubclass}</strong>
            {selectedChampion.subclass === activeSubclass ? (
              <span style={{ color: "#38bdf8", marginLeft: 6 }}>
                (Synced to {selectedChampion.name})
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (selectedChampion.subclass) {
                    setInspectedSubclass(selectedChampion.subclass);
                  }
                }}
                style={{
                  marginLeft: 8,
                  padding: "2px 8px",
                  minHeight: 24,
                  fontSize: 11.5,
                  cursor: "pointer",
                  borderColor: "#38bdf8",
                  color: "#38bdf8",
                }}
              >
                Re-sync to {selectedChampion.name} ({selectedChampion.subclass ?? "Unknown"})
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 14, fontSize: 12, color: "#cbd5e1", flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span
                style={{
                  width: 14,
                  height: 3,
                  background: "#22c55e",
                  display: "inline-block",
                  borderRadius: 2,
                }}
              />
              Solid Green = BEATS ({beatsList.length})
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span
                style={{
                  width: 14,
                  height: 0,
                  borderTop: "2.5px dashed #ef4444",
                  display: "inline-block",
                }}
              />
              Dashed Red = VULNERABLE TO ({vulnerableToList.length})
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 1060 560"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Wild Rift Combat Triangle and 13 Subclass Draft Matchup Map"
          style={{
            width: "100%",
            maxWidth: "100%",
            height: "auto",
            maxHeight: 540,
            display: "block",
            background: "radial-gradient(circle at 50% 44%, #162238 0%, #0b1220 100%)",
            borderRadius: 8,
            border: "1px solid #1e293b",
          }}
        >
          <defs>
            <marker
              id="ct-arrow-macro"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#cbd5e1" />
            </marker>
            <marker
              id="ct-arrow-beats"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#22c55e" />
            </marker>
            <marker
              id="ct-arrow-vulnerable"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#ef4444" />
            </marker>
          </defs>

          {/* 5 Class Territory Halos */}
          {Object.values(TERRITORY_META).map((t) => (
              <g key={t.title}>
                <rect
                  x={t.x}
                  y={t.y}
                  width={t.w}
                  height={t.h}
                  rx={20}
                  fill={t.fill}
                  stroke={t.stroke}
                  strokeWidth={1.6}
                />
                <text
                  x={t.labelX}
                  y={t.labelY}
                  textAnchor="middle"
                  fill={t.accent}
                  fontSize={13.5}
                  fontWeight={800}
                  letterSpacing="0.06em"
                >
                  {t.title}{" "}
                  <tspan fill="#cbd5e1" fontWeight={600} fontSize={12}>
                    ({t.subtitle})
                  </tspan>
                </text>
              </g>
          ))}

          {/* 3 Main Macro Triangle Directional BEATS Edges */}
          {MACRO_TRIANGLE_EDGES.map((edge) => (
            <g key={edge.id}>
              <line
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={edge.color}
                strokeOpacity={0.82}
                strokeWidth={3.2}
                markerEnd="url(#ct-arrow-macro)"
              />
              <rect
                x={edge.badgeX - edge.badgeWidth / 2}
                y={edge.badgeY - 13}
                width={edge.badgeWidth}
                height={26}
                rx={13}
                fill="#0b1220"
                stroke={edge.color}
                strokeWidth={1.6}
              />
              <text
                x={edge.badgeX}
                y={edge.badgeY + 4}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize={11.5}
                fontWeight={800}
                letterSpacing="0.03em"
              >
                {edge.label}
              </text>
            </g>
          ))}

          {/* Dynamic Matchup Arrows: Dashed Red VULNERABLE TO */}
          {vulnerableToList.map((counterSub) => {
            const fromNode = SUBCLASS_DATA[counterSub];
            const isMutual = beatsSet.has(counterSub);
            const pathD = buildCurvedArrowPath(
              fromNode,
              activeMeta,
              -1,
              isMutual ? 26 : 16
            );
            return (
              <path
                key={`vuln-${counterSub}-${activeSubclass}`}
                d={pathD}
                fill="none"
                stroke="#ef4444"
                strokeWidth={2.4}
                strokeDasharray="6 4"
                strokeOpacity={0.9}
                markerEnd="url(#ct-arrow-vulnerable)"
              />
            );
          })}

          {/* Dynamic Matchup Arrows: Solid Green BEATS */}
          {beatsList.map((targetSub) => {
            const toNode = SUBCLASS_DATA[targetSub];
            const isMutual = vulnerableSet.has(targetSub);
            const pathD = buildCurvedArrowPath(
              activeMeta,
              toNode,
              1,
              isMutual ? 26 : 16
            );
            return (
              <path
                key={`beats-${activeSubclass}-${targetSub}`}
                d={pathD}
                fill="none"
                stroke="#22c55e"
                strokeWidth={2.8}
                strokeOpacity={0.95}
                markerEnd="url(#ct-arrow-beats)"
              />
            );
          })}

          {/* 13 Interactive Subclass Nodes */}
          {ALL_SUBCLASSES.map((subId) => {
            const node = SUBCLASS_DATA[subId];
            const isActive = subId === activeSubclass;
            const isBeatTarget = beatsSet.has(subId);
            const isCounterSource = vulnerableSet.has(subId);
            const isSelectedChampSub = selectedChampion.subclass === subId;
            const count = championsBySubclass.get(subId)?.length ?? 0;

            const strokeColor = isActive
              ? "#38bdf8"
              : isBeatTarget
              ? "#22c55e"
              : isCounterSource
              ? "#ef4444"
              : "#475569";

            const fillColor = isActive
              ? "#0c2d48"
              : isBeatTarget
              ? "#0d291c"
              : isCounterSource
              ? "#2b1218"
              : "#111c30";

            const badgeText = isActive
              ? isSelectedChampSub
                ? "SELECTED"
                : "ACTIVE"
              : isBeatTarget
              ? "BEATS"
              : isCounterSource
              ? "COUNTER"
              : `${count}`;

            const badgeWidth = isActive
              ? isSelectedChampSub
                ? 64
                : 50
              : isBeatTarget
              ? 48
              : isCounterSource
              ? 56
              : 26;

            const badgeBg = isActive
              ? "#0284c7"
              : isBeatTarget
              ? "#15803d"
              : isCounterSource
              ? "#b91c1c"
              : "#1e293b";

            return (
              <g
                key={subId}
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${subId} subclass (${count} champions)`}
                onClick={() => setInspectedSubclass(subId)}
                onKeyDown={(e) => handleNodeKeyDown(e, subId)}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={node.x - node.w / 2}
                  y={node.y - node.h / 2}
                  width={node.w}
                  height={node.h}
                  rx={10}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isActive ? 2.6 : isBeatTarget || isCounterSource ? 2 : 1.3}
                />
                <text
                  x={node.x - node.w / 2 + 12}
                  y={node.y - 4}
                  fill="#f8fafc"
                  fontSize={14.5}
                  fontWeight={700}
                >
                  {node.id}
                </text>
                <text
                  x={node.x - node.w / 2 + 12}
                  y={node.y + 14}
                  fill="#94a3b8"
                  fontSize={11}
                  fontWeight={500}
                >
                  {node.tagline}
                </text>
                <rect
                  x={node.x + node.w / 2 - badgeWidth - 7}
                  y={node.y - node.h / 2 + 6}
                  width={badgeWidth}
                  height={16}
                  rx={8}
                  fill={badgeBg}
                />
                <text
                  x={node.x + node.w / 2 - badgeWidth / 2 - 7}
                  y={node.y - node.h / 2 + 17}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={9.5}
                  fontWeight={800}
                >
                  {badgeText}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

        {/* Right-Hand Draft & Counter Breakdown Panel */}
        <div
          style={{
            width: "100%",
            background: "#0f172a",
            border: "1px solid #334155",
            borderRadius: 10,
            padding: 14,
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            maxHeight: 620,
            overflowY: "auto",
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#f8fafc" }}>
              Draft &amp; Counter Breakdown: {activeSubclass}
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Click any subclass badge to inspect its matchups or click any champion chip to load them into the optimizer.
            </div>
          </div>

          {/* 1. Countered By (Roles That Beat [Selected Subclass]) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                color: "#f87171",
                letterSpacing: "0.02em",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>Countered By (Roles That Beat {activeSubclass})</span>
              <span style={{ fontSize: 11.5, color: "#94a3b8", fontWeight: 600 }}>
                {vulnerableToList.length} roles
              </span>
            </div>
            {vulnerableToList.map((counterSub) => (
              <SubclassMatchupCard
                key={`countered-by-${counterSub}`}
                subclass={counterSub}
                mechanic={getCounterMechanic(counterSub, activeSubclass)}
                variant="counteredBy"
                champions={championsBySubclass.get(counterSub) ?? []}
                selectedChampionId={selectedChampion.id}
                onInspectSubclass={setInspectedSubclass}
                onSelectChampion={onSelectChampion}
              />
            ))}
          </div>

          {/* 2. [Selected Subclass] Beats (Favorable Matchups & Target Champions) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                color: "#4ade80",
                letterSpacing: "0.02em",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>{activeSubclass} Beats (Favorable Matchups &amp; Target Champions)</span>
              <span style={{ fontSize: 11.5, color: "#94a3b8", fontWeight: 600 }}>
                {beatsList.length} roles
              </span>
            </div>
            {beatsList.map((targetSub) => (
              <SubclassMatchupCard
                key={`beats-${targetSub}`}
                subclass={targetSub}
                mechanic={getCounterMechanic(activeSubclass, targetSub)}
                variant="beats"
                champions={championsBySubclass.get(targetSub) ?? []}
                selectedChampionId={selectedChampion.id}
                onInspectSubclass={setInspectedSubclass}
                onSelectChampion={onSelectChampion}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Below Triangle: Full-Width "Why Pick This Subclass?" Draft Insight & Itemization Advisor */}
      <aside
        style={{
          width: "100%",
          marginTop: 20,
          background: "#0f172a",
          border: "1px solid #334155",
          borderRadius: 10,
          padding: 16,
          boxSizing: "border-box",
        }}
      >
        <div className="combat-triangle-advisor-grid">
          {/* Left Column: Subclass Role Summary, Macro Triangle Advantage, Intra-Class & Subclass Nuance */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <h3 style={{ margin: 0, fontSize: 18, color: "#f8fafc" }}>
                  Why Pick {activeMeta.id}?
                </h3>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "2px 10px",
                    borderRadius: 999,
                    background: activeTerritory.fill,
                    border: `1px solid ${activeTerritory.accent}`,
                    color: activeTerritory.accent,
                  }}
                >
                  {activeTerritory.title}
                </span>
              </div>
              <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>
                {activeMeta.tagline} • {activeChampions.length} Wild Rift champions
              </div>
            </div>

            {/* 1. Macro Triangle Advantage */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "11px 13px",
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#38bdf8", marginBottom: 5 }}>
                1. Macro Triangle Advantage
              </div>
              <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.5 }}>
                {activeMeta.macroAdvantage}
              </div>
            </div>

            {/* 2. Intra-Class & Subclass Nuance */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "11px 13px",
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#a855f7", marginBottom: 5 }}>
                2. Intra-Class & Subclass Nuance
              </div>
              <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.5, marginBottom: 8 }}>
                {activeMeta.intraClassNuance}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                <span style={{ color: "#4ade80", fontWeight: 700 }}>
                  Beats: {beatsList.join(", ")}
                </span>
                <span style={{ color: "#64748b" }}>•</span>
                <span style={{ color: "#f87171", fontWeight: 700 }}>
                  Vulnerable to: {vulnerableToList.length > 0 ? vulnerableToList.join(", ") : "None"}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Enemy Comp Threat Toggle, Slot 1-2 vs Slot 3+ Guidance, Trap Items, Champion Chips */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* 3. Enemy Comp Threat Toggle */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "11px 13px",
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#fbbf24", marginBottom: 7 }}>
                3. Enemy Comp Threat Toggle (Live Optimizer Sync)
              </div>
              <div className="combat-triangle-comp-grid">
                {ENEMY_COMP_OPTIONS.map((opt) => {
                  const active = enemyComposition === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeEnemyComposition(opt.id)}
                      title={opt.shortNote}
                      style={{
                        padding: "7px 10px",
                        minHeight: 36,
                        fontSize: 12.5,
                        cursor: "pointer",
                        textAlign: "left",
                        borderRadius: 7,
                        background: active ? "#0369a1" : "#0f172a",
                        borderColor: active ? "#38bdf8" : "#475569",
                        color: active ? "#f8fafc" : "#cbd5e1",
                        fontWeight: active ? 700 : 500,
                      }}
                    >
                      <div>{opt.label}</div>
                      <div style={{ fontSize: 11, color: active ? "#bae6fd" : "#94a3b8", fontWeight: 400 }}>
                        {opt.shortNote}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Slot 1-2 Core Spike vs Slot 3+ Scaling + Trap Items */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "11px 13px",
                display: "flex",
                flexDirection: "column",
                gap: 7,
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#4ade80" }}>
                4. Slot 1–2 Core Spike vs. Slot 3+ Scaling
              </div>
              <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.45 }}>
                <strong style={{ color: "#93c5fd" }}>Slot 1–2 Spike:</strong> {activeMeta.slot12Core}
              </div>
              <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.45 }}>
                <strong style={{ color: "#93c5fd" }}>Slot 3+ Scaling:</strong> {activeMeta.slot3PlusScaling}
              </div>
              <div style={{ fontSize: 12.5, color: "#fca5a5", lineHeight: 1.45, marginTop: 2 }}>
                <strong>Trap Items to Avoid:</strong> {activeMeta.trapItems.join(" · ")}
              </div>
            </div>

            {/* 5. Playable Wild Rift Champion Chips */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "11px 13px",
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#e2e8f0", marginBottom: 8 }}>
                5. Playable Wild Rift {activeMeta.id}s ({activeChampions.length})
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  maxHeight: 185,
                  overflowY: "auto",
                }}
              >
                {activeChampions.map((champ) => {
                  const isSelected = champ.id === selectedChampion.id;
                  return (
                    <button
                      key={champ.id}
                      type="button"
                      onClick={() => onSelectChampion(champ.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "3px 10px 3px 4px",
                        minHeight: 30,
                        borderRadius: 999,
                        fontSize: 12,
                        cursor: "pointer",
                        background: isSelected ? "#0369a1" : "#0f172a",
                        borderColor: isSelected ? "#38bdf8" : "#475569",
                        color: isSelected ? "#f8fafc" : "#cbd5e1",
                        fontWeight: isSelected ? 700 : 500,
                      }}
                    >
                      <GameIcon
                        src={champ.avatar}
                        alt={champ.name}
                        size={22}
                        rounded="full"
                        accent={isSelected ? "#38bdf8" : "#475569"}
                      />
                      <span>{champ.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
