import type { Champion } from "../types";

export const HYBRID_CHAMPION_IDS = new Set([
  "volibear",
  "jax",
  "shyvana",
  "warwick",
  "udyr",
  "kayle",
  "kaisa",
  "kai_sa",
  "varus",
  "ezreal",
  "katarina",
  "akali",
  "corki",
  "teemo",
  "malphite",
  "amumu",
  "cho_gath",
  "chogath",
  "gragas",
  "shen",
  "galio",
  "twisted_fate",
  "twitch",
  "nasus",
  "nunu",
  "nunu_willump",
  "xin_zhao",
]);

/** Gold-value ratio of 1 AP to 1 AD (Heuristic: AP costs about 60% of AD per point in shop items). */
const AP_PER_AD_VALUE = 1.6;
/** Kit AP share inside this band means the kit pays off with both damage types. */
/** Below this kit AP share, AP-category items are not legal (Heuristic threshold). */
export const MIN_KIT_AP_SHARE_FOR_AP_ITEMS = 0.15;
export const HYBRID_AP_SHARE_BAND: [number, number] = [0.35, 0.65];

/**
 * AP share of the kit's ratio-weighted damage per second (Modeled from ability
 * ratios and max-rank cooldowns; basic attacks count as 100% AD once per second
 * for melee and 80% for ranged champions). Only for kits whose values are all
 * verified in game (source "global-7.3-ingame"); undefined otherwise.
 */
export function verifiedKitApShare(champion: Champion): number | undefined {
  const abilities = champion.abilities ?? [];
  if (abilities.length === 0 || abilities.some((a) => a.source !== "global-7.3-ingame")) return undefined;
  let ad = champion.isRanged ? 0.8 : 1;
  let ap = 0;
  for (const a of abilities) {
    const cd = a.cooldown.length > 0 ? a.cooldown[a.cooldown.length - 1] : 0;
    if (cd <= 0) continue;
    const hits = Math.max(1, a.hits ?? 1);
    ad += (((a.scaling.totalAD ?? 0) + (a.scaling.bonusAD ?? 0)) * hits) / cd;
    ap += ((a.scaling.ap ?? 0) * hits * AP_PER_AD_VALUE) / cd;
  }
  return ap / Math.max(1e-9, ad + ap);
}

export function isHybridChampion(champion: Champion): boolean {
  // Measured kit values win over the hand list (e.g. Volibear 7.3 is AD-weighted).
  const share = verifiedKitApShare(champion);
  if (share !== undefined) return share >= HYBRID_AP_SHARE_BAND[0] && share <= HYBRID_AP_SHARE_BAND[1];
  return HYBRID_CHAMPION_IDS.has(champion.id.toLowerCase());
}

/**
 * Whether the AD vs AP vs hybrid comparison is offered. It is a what-if tool, so
 * it stays available for the hand-listed hybrids even when the verified kit says
 * the recommended build is single-damage-type (e.g. Volibear).
 */
export function hasHybridComparison(champion: Champion): boolean {
  return isHybridChampion(champion) || HYBRID_CHAMPION_IDS.has(champion.id.toLowerCase());
}
