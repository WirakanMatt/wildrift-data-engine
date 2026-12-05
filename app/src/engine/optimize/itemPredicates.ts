import { isHybridChampion } from "../calculator";
import type { Champion, ChampionArchetype, Item } from "../types";
import { AP_ONLY_PEN_IDS, AP_SCALING_CORE_IDS, PHYSICAL_ONLY_PEN_IDS, T3_BOOT_IDS } from "./idSets";

export function isBootItem(item: Item): boolean {
  if (item.tier === "enchant") return false;
  return item.uniqueGroups.includes("boots") || item.category === "Boots";
}

export function isT3Boot(item: Item): boolean {
  return T3_BOOT_IDS.has(item.id) || item.name.includes("(T3)");
}

export function hasSplitPenConflict(
  cand: Item,
  archetype: ChampionArchetype,
  chosenItems: Item[],
  champion?: Champion
): boolean {
  const isApArchetype = archetype === "APMage" || archetype === "APBruiser";
  const hasApCore = chosenItems.some((it) => AP_SCALING_CORE_IDS.has(it.id));
  const totalChosenAp = chosenItems.reduce((s, it) => s + (it.stats.ap ?? 0), 0);
  const totalChosenAd = chosenItems.reduce((s, it) => s + (it.stats.ad ?? 0), 0);
  const isApLeaning = isApArchetype || hasApCore || totalChosenAp > totalChosenAd + 30;
  const isAdLeaning =
    archetype === "CritMarksman" ||
    archetype === "ADAssassin" ||
    (archetype === "ADFighter" &&
      !(champion && isHybridChampion(champion)) &&
      !isApLeaning) ||
    totalChosenAd > totalChosenAp + 30;

  const isCandPhysicalPen =
    PHYSICAL_ONLY_PEN_IDS.has(cand.id) ||
    (cand.uniqueGroups.includes("last_whisper") && cand.id !== "terminus");
  const isCandApPen =
    AP_ONLY_PEN_IDS.has(cand.id) ||
    (cand.uniqueGroups.includes("void_pen") && cand.id !== "terminus");

  if (isApLeaning && isCandPhysicalPen) {
    return true;
  }
  if (isAdLeaning && isCandApPen) {
    return true;
  }
  const hasPhysPen = chosenItems.some(
    (it) =>
      PHYSICAL_ONLY_PEN_IDS.has(it.id) ||
      (it.uniqueGroups.includes("last_whisper") && it.id !== "terminus")
  );
  if (hasPhysPen && (AP_SCALING_CORE_IDS.has(cand.id) || isCandApPen)) {
    return true;
  }
  const hasApPen = chosenItems.some(
    (it) =>
      AP_ONLY_PEN_IDS.has(it.id) ||
      (it.uniqueGroups.includes("void_pen") && it.id !== "terminus")
  );
  if (hasApPen && isCandPhysicalPen) {
    return true;
  }
  return false;
}
