import type { Champion, Item } from "../types";

const UNIQUE_GROUP_LABELS: Record<string, string> = {
  last_whisper: "% Armor Pen / Shred (1 max: Cleaver, LDR, Mortal, Serylda's, Terminus)",
  void_pen: "% Magic Pen (Void / Blight)",
  boots: "Boots",
  spellblade: "Spellblade",
  tear: "Tear of the Goddess",
  lifeline: "Lifeline",
  crit_amp: "Crit Modifier",
  cleaver: "Armor Shred (Black Cleaver / Terminus)",
  deathcap: "Deathcap",
  immolate: "Immolate Aura (1 max: Sunfire Aegis or Hollow Radiance)",
  support_quest: "Support Quest (1 max)",
};

export function getItemRestrictionReason(
  candidate: Item,
  champion: Champion,
  otherEquippedItems: Item[]
): string | null {
  if (candidate.rangedOnly && !champion.isRanged) {
    return "Ranged champions only";
  }
  if (candidate.meleeOnly && champion.isRanged) {
    return "Melee champions only";
  }
  for (const equipped of otherEquippedItems) {
    if (equipped.id === candidate.id) {
      return `Already equipped`;
    }
    for (const group of candidate.uniqueGroups) {
      if (equipped.uniqueGroups.includes(group)) {
        const label = UNIQUE_GROUP_LABELS[group] ?? group;
        return `Conflicts with ${equipped.name} (${label})`;
      }
    }
  }
  return null;
}
