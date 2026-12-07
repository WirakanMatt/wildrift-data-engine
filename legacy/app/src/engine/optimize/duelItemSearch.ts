import { sliceBuildToItemCount } from "../benchmarkSlice";
import { inferChampionArchetype } from "../calc/archetype";
import { simulateDuel } from "../calc/fightSim";
import type { BuildConfig, Champion, Item, Rune } from "../types";
import { MANA_BURN_ITEM_IDS, isManalessChampion } from "./idSets";
import { SLOT_LEVELS } from "./itemSearch";
import { isBootItem } from "./itemPredicates";
import { isItemAllowedForArchetype } from "./legality";

/**
 * Item search driven by the fight simulator against a REAL enemy build (Modeled).
 * Beam search over 5 core slots; a prefix of k items is scored by simulating a 1v1 at level
 * SLOT_LEVELS[k-1] where the enemy also owns its first k items. Objective = sum of those duel
 * advantages (anti-symmetric, each in about -2..2), so an early spike counts as much as a late one.
 * No hand-written item bonuses. Keystone and runes are held fixed (the caller's page).
 *
 * Limits (same as fightSim): no CC, range, mobility or ally effects; timing constants are Estimated.
 */
export const DUEL_BEAM_WIDTH = 3;
export const DUEL_PREFILTER_SIZE = 14;

export interface DuelItemSearchInput {
  me: Champion;
  enemy: Champion;
  enemyBuild: BuildConfig;
  /** Legal, non-boot candidates (the caller applies shop and archetype legality). */
  corePool: Item[];
  bootPool: Item[];
  allItems: Item[];
  allRunes: Rune[];
  /** Keystone, stacks and rune page to hold fixed. */
  base: BuildConfig;
}

export interface DuelItemSearchResult {
  build: BuildConfig;
  objective: number;
  /** Simulated duel advantage after each of the 5 core slots (and boots last). */
  advantageByItemCount: number[];
  evaluations: number;
}

function conflicts(cand: Item, chosen: Item[]): boolean {
  return chosen.some((it) => it.id === cand.id || it.name === cand.name || it.uniqueGroups.some((g) => cand.uniqueGroups.includes(g)));
}

export function searchItemsVsEnemy(input: DuelItemSearchInput): DuelItemSearchResult {
  const { me, enemy, allItems, allRunes } = input;
  const itemMap = new Map(allItems.map((i) => [i.id, i]));
  const myArch = inferChampionArchetype(me);
  const enemyArch = inferChampionArchetype(enemy);
  let evaluations = 0;
  const cache = new Map<string, number>();
  const advantage = (ids: string[], level: number, enemyCount: number): number => {
    const key = `${level}|${enemyCount}|${ids.join(",")}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const mine: BuildConfig = { ...input.base, itemIds: ids };
    const theirs = sliceBuildToItemCount(input.enemyBuild, itemMap, enemyCount);
    const r = simulateDuel(
      { champion: me, level, build: mine, archetype: myArch },
      { champion: enemy, level, build: theirs, archetype: enemyArch },
      allItems,
      allRunes
    );
    evaluations += 4;
    cache.set(key, r.score);
    return r.score;
  };

  // 1. Prefilter: each item alone against the enemy's first item at level 11.
  const ranked = input.corePool
    .map((cand) => ({ cand, s: advantage([cand.id], SLOT_LEVELS[2], 1) }))
    .sort((a, b) => b.s - a.s || a.cand.id.localeCompare(b.cand.id));
  const shortlist = ranked.slice(0, DUEL_PREFILTER_SIZE).map((r) => r.cand);

  // 2. Beam over the 5 core slots.
  type State = { items: Item[]; objective: number; trace: number[] };
  let beam: State[] = [{ items: [], objective: 0, trace: [] }];
  for (let slot = 0; slot < SLOT_LEVELS.length; slot++) {
    const next = new Map<string, State>();
    for (const state of beam) {
      for (const cand of shortlist) {
        if (conflicts(cand, state.items)) continue;
        const items = [...state.items, cand];
        const adv = advantage(items.map((i) => i.id), SLOT_LEVELS[slot], slot + 1);
        const objective = state.objective + adv;
        const key = items.map((i) => i.id).sort().join(",");
        const prev = next.get(key);
        if (!prev || prev.objective < objective) next.set(key, { items, objective, trace: [...state.trace, adv] });
      }
    }
    if (next.size === 0) break;
    beam = [...next.values()]
      .sort((a, b) => b.objective - a.objective || a.items.map((i) => i.id).join().localeCompare(b.items.map((i) => i.id).join()))
      .slice(0, DUEL_BEAM_WIDTH);
  }
  const best = beam[0];
  const coreIds = best.items.map((i) => i.id);

  // 3. Boots at level 15 against the enemy's full build.
  let bootId: string | undefined;
  let bootAdv = -Infinity;
  for (const boot of input.bootPool) {
    if (conflicts(boot, best.items)) continue;
    const s = advantage([...coreIds, boot.id], 15, 6);
    if (s > bootAdv + 1e-12 || (Math.abs(s - bootAdv) <= 1e-12 && bootId !== undefined && boot.id < bootId)) {
      bootAdv = s;
      bootId = boot.id;
    }
  }
  const itemIds = bootId ? [...coreIds, bootId] : coreIds;
  return {
    build: { ...input.base, itemIds },
    objective: best.objective + (bootId ? bootAdv : 0),
    advantageByItemCount: [...best.trace, ...(bootId ? [bootAdv] : [])],
    evaluations,
  };
}

/** Same shop rules the rule engine uses (English-verified items, no mana items for manaless champions, archetype legality). */
export function legalPoolsFor(champion: Champion, items: Item[], hasHeavyHealing = false): { corePool: Item[]; bootPool: Item[] } {
  const archetype = inferChampionArchetype(champion);
  const manaless = isManalessChampion(champion);
  const pool = items.filter(
    (it) =>
      it.englishVerified !== false &&
      !(manaless && ((it.stats.mana ?? 0) > 0 || it.uniqueGroups.includes("tear") || MANA_BURN_ITEM_IDS.has(it.id)))
  );
  return {
    bootPool: pool.filter(isBootItem),
    corePool: pool.filter(
      (it) => !isBootItem(it) && !it.uniqueGroups.includes("support_quest") && isItemAllowedForArchetype(it, champion, archetype, "Standard", hasHeavyHealing)
    ),
  };
}
