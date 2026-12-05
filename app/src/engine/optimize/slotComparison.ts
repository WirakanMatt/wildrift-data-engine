import { computeSlotWPAAnalysis } from "../calculator";
import type { BuildConfig, Champion, Item, Rune, SlotCandidateWPA, TargetDummy, ThreatProfile } from "../types";

/**
 * Compares and ranks legal candidate items for a specific build slot by marginal WPA
 * and normalized relative slot win probability.
 */
export function compareItemsForSlot(
  champion: Champion,
  build: BuildConfig,
  slotIndex: number,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 },
  candidateItemIds?: string[]
): SlotCandidateWPA[] {
  return computeSlotWPAAnalysis(
    champion,
    build,
    slotIndex,
    items,
    runes,
    target,
    threat,
    candidateItemIds
  ).candidates;
}
