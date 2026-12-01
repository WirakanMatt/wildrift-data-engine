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

export function getRuneTooltip(rune: Rune): string {
  return WAVE1_RUNE_TOOLTIPS[rune.id] ?? rune.description ?? "Kit interaction and scaling details.";
}
