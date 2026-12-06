import type { Ability } from "../types";

// Ability unlock/rank model (Modeled; the constants below are Estimated, not
// verified against Patch 7.3 notes. Adjust here only, in one place.)
//
// Assumptions: 15 levels = 15 skill points. The ultimate unlocks at level 5 and
// ranks up at 9 and 13 (3 points, matching the 3-entry ultimate arrays). The
// remaining 12 points go to 3 basic abilities, spread evenly and rounded up
// (max 4 ranks, matching the 4-entry basic arrays).
export const ULTIMATE_UNLOCK_LEVELS: readonly number[] = [5, 9, 13];
const BASIC_ABILITY_COUNT = 3;

export function isUltimateAbility(ability: Pick<Ability, "id">): boolean {
  return /(?:^|_)r(?:_|$)|ult/.test(ability.id);
}

export function ultimateRank(level: number): number {
  return ULTIMATE_UNLOCK_LEVELS.filter((unlock) => level >= unlock).length;
}

export function basicAbilityRank(level: number): number {
  const points = Math.max(1, level) - ultimateRank(level);
  return Math.max(1, Math.ceil(points / BASIC_ABILITY_COUNT));
}

/**
 * Ranks of the three basic abilities for a champion with a known skill order (ids in max-first order).
 * Rule (matches the owner's Ambessa level 9 setup Q4 W2 E1 with 7 basic points): one point in each basic in
 * priority order, then fill the first to 4, then the second, then the third.
 */
export function skillOrderRanks(order: readonly string[], level: number): Record<string, number> {
  const ranks: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  let points = Math.max(0, Math.max(1, level) - ultimateRank(level));
  for (const id of order) if (points > 0) { ranks[id] = 1; points--; }
  for (const id of order) {
    const add = Math.min(points, 3);
    ranks[id] += add;
    points -= add;
  }
  return ranks;
}

/** Zero-based rank index into `base`/`cooldown`, or -1 if the ability is not yet unlocked. */
export function abilityRankIndex(ability: Pick<Ability, "id" | "base">, level: number, skillOrder?: readonly string[]): number {
  const ordered = !isUltimateAbility(ability) && skillOrder?.includes(ability.id) ? skillOrderRanks(skillOrder, level)[ability.id] : undefined;
  const rank = isUltimateAbility(ability) ? ultimateRank(level) : ordered ?? basicAbilityRank(level);
  if (rank <= 0) return -1;
  return Math.min(rank, Math.max(1, ability.base.length)) - 1;
}
