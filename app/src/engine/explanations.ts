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

export function getItemKitTooltip(item: Item): string {
  return WAVE1_ITEM_TOOLTIPS[item.id] ?? item.englishDescription ?? item.description ?? "Item stats and passive interaction.";
}
