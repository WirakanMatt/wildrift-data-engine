import type { Rune } from "./types";

const WAVE1_RUNE_TOOLTIPS: Record<string, string> = {
  conqueror: "Wave 1 bruisers: stacking adaptive force sustains extended Q/auto trades; max stacks add melee omnivamp after post-mitigation damage.",
  grasp_of_the_undying: "Juggernauts: repeated melee trades convert max HP into magic proc damage and healing while building frontline durability.",
  fleet_footwork: "Gnar: energized movement and attacks provide lane sustain, kiting, and the spacing needed to cycle Mini form safely.",
  legend_haste: "Fighters: takedown and farm stacks accelerate Q/E/R rotations, improving spell-vamp uptime and peel windows.",
  legend_alacrity: "On-hit fighters: takedown and farm stacks add attack speed for Hyper, on-hit, and Spellblade trigger frequency.",
  last_stand: "Drain bruisers: increases damage while low health, improving the healing returned by post-mitigation Q and omnivamp.",
  cut_down: "Front-loaded fighters: increases damage against high-health targets before the first rotation and armor-pen breakpoint.",
};

const WAVE2_3_RUNE_TOOLTIPS: Record<string, string> = {
  first_strike: "Wave 2/3 burst and artillery: opening damage grants bonus gold and amplified follow-up, ideal for Shadow Kayn, Zed, Jayce, and Ezreal poke windows.",
  electrocute: "Assassins: three-hit burst rewards short Akali, Zed, Fizz, Kha'Zix, and Talon rotations before the target can disengage.",
  sudden_impact: "AD/AP assassins: dash, blink, or stealth entry converts the first spell rotation into a stronger penetration-backed execute window.",
  lethal_tempo: "Marksmen and on-hit skirmishers: sustained attacks build attack speed and adaptive damage for Kai'Sa/Vayne/Varus multi-hit patterns.",
  empowerment: "Crit and spell-weaving carries: empowers the next attack or ability window, scaling with two-item crit, Muramana poke, and caster rotations.",
  legend_haste: "Skirmishers and assassins: haste shortens repeated mobility and ultimate cooldowns so Kayn, Yasuo, and Ekko can re-enter fights.",
  legend_alacrity: "On-hit marksmen: attack-speed stacks increase Kai'Sa/Vayne/Varus/Ashe hit cadence and multi-target proc frequency.",
};

const WAVE4_6_RUNE_TOOLTIPS: Record<string, string> = {
  arcane_comet: "Zone mages: repeated spells and plants/pets refresh poke pressure while Zyra, Brand, Morgana, and control mages keep targets inside burn zones.",
  phase_rush: "Battlemages: three damaging hits grant the movement burst needed for Vladimir, Swain, Ryze, Sylas, and Lissandra to exit after their rotation.",
  guardian: "Enchanters and engage supports: shields the ally on the first hostile trade, improving Soraka/Yuumi/Lulu protection and tank-support entry survival.",
  glacial_augment: "Catchers: immobilizing CC creates a slow field that extends Rakan, Bard, Senna, Zyra, and Lux peel or pick windows.",
  font_of_life: "Tank supports: CC marks let allied attacks heal the team, matching Alistar, Leona, Nautilus, Thresh, and Rell engage patterns.",
  aftershock: "Vanguards: hard CC grants resistances and a delayed shockwave, converting Leona/Nautilus/Alistar initiation into a survivable frontline trade.",
  ice_overlord: "Tank alternative keystone: rewards close-range control with defensive stats and an engage slow when Aftershock is unavailable in the published rune set.",
  revitalize: "Enchanters: increases low-health healing and shielding, amplifying Heal & Shield Power on Soraka, Yuumi, Sona, Nami, and Lulu.",
  manaflow_band: "Control and artillery mages: repeated spell hits solve mana pressure so Blackfire/Liandry or Luden rotations can continue through zone control.",
};

export function getRuneTooltip(rune: Rune): string {
  return WAVE1_RUNE_TOOLTIPS[rune.id] ?? WAVE2_3_RUNE_TOOLTIPS[rune.id] ?? WAVE4_6_RUNE_TOOLTIPS[rune.id] ?? rune.description ?? "Kit interaction and scaling details.";
}
