import { type WindowFocus, evaluateKeystoneWindows, windowScore, windowWeights } from "../calc/keystoneWindows";
import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";

/**
 * Pure-math item search: one objective, no per-champion or per-item rules.
 *
 * Objective (Modeled): the 2s/5s/10s fight-window score from calc/keystoneWindows
 * (damage dealt and damage survived, incl. healing), relative to the same champion
 * with no items at the same level. Build order matters, so a build's value is the
 * sum of log window scores of each prefix at the level that item is usually
 * finished (SLOT_LEVELS).
 *
 * Only real game constraints are enforced: one of each item, unique item groups,
 * one pair of boots, and the caller's pool (e.g. no mana items on manaless champions).
 */

/** Level at which item k (1..5) is typically completed (Estimated; tune with match data). */
export const SLOT_LEVELS = [7, 9, 11, 13, 15] as const;
const BOOT_LEVEL = 15;
/** Search width (bounded compute: about 1-2k evaluateBuild calls per build). */
export const BEAM_WIDTH = 3;
export const PREFILTER_SIZE = 18;

export interface ItemSearchInput {
  champion: Champion;
  archetype: ChampionArchetype;
  focus: WindowFocus;
  corePool: Item[];
  bootPool: Item[];
  allItems: Item[];
  allRunes: Rune[];
  target: TargetDummy;
  threat: ThreatProfile;
  keystoneId: string;
  keystoneStacks: number;
  runePage?: RunePage;
  /** Optional legality filter (e.g. AD-only or AP-only pools for the hybrid comparison). */
  slotConstraint?: (cand: Item, slot: number, chosen: Item[]) => boolean;
}

export interface ItemSearchResult {
  build: BuildConfig;
  /** Sum of log window scores over item prefixes (higher is better). */
  objective: number;
  /** Window score of the full build at level 15 (1.0 = no items). */
  finalScore: number;
  evaluations: number;
}

function conflicts(cand: Item, chosen: Item[]): boolean {
  return chosen.some(
    (it) => it.id === cand.id || it.name === cand.name || it.uniqueGroups.some((g) => cand.uniqueGroups.includes(g))
  );
}

export function searchItems(input: ItemSearchInput): ItemSearchResult {
  const { champion, archetype, focus, allItems, allRunes, target, threat } = input;
  const weights = windowWeights(archetype, focus);
  const config = (itemIds: string[]): BuildConfig => ({
    itemIds,
    keystoneId: input.keystoneId,
    keystoneStacks: input.keystoneStacks,
    runePage: input.runePage,
  });
  let evaluations = 0;
  const references = new Map<number, ReturnType<typeof evaluateKeystoneWindows>>();
  const reference = (level: number) => {
    let ref = references.get(level);
    if (!ref) {
      ref = evaluateKeystoneWindows(champion, level, { itemIds: [], keystoneId: "none", keystoneStacks: 0, runePage: input.runePage }, allItems, allRunes, target, threat, archetype);
      references.set(level, ref);
      evaluations += 1;
    }
    return ref;
  };
  const cache = new Map<string, number>();
  const score = (itemIds: string[], level: number): number => {
    const key = `${level}|${itemIds.join(",")}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const result = evaluateKeystoneWindows(champion, level, config(itemIds), allItems, allRunes, target, threat, archetype);
    evaluations += 2;
    const s = windowScore(result, reference(level), weights);
    cache.set(key, s);
    return s;
  };

  // 1. Prefilter: each item alone at a mid-game level. Keeps the beam small.
  const midLevel = SLOT_LEVELS[2];
  const ranked = input.corePool
    .filter((cand) => !input.slotConstraint || input.slotConstraint(cand, 0, []) || input.slotConstraint(cand, 2, []))
    .map((cand) => ({ cand, s: score([cand.id], midLevel) }))
    .sort((a, b) => b.s - a.s || a.cand.id.localeCompare(b.cand.id));
  const shortlist = ranked.slice(0, PREFILTER_SIZE).map((r) => r.cand);

  // 2. Beam search over the 5 non-boot slots.
  type State = { items: Item[]; objective: number };
  let beam: State[] = [{ items: [], objective: 0 }];
  for (let slot = 0; slot < SLOT_LEVELS.length; slot++) {
    const next: State[] = [];
    const seen = new Set<string>();
    for (const state of beam) {
      for (const cand of shortlist) {
        if (conflicts(cand, state.items)) continue;
        if (input.slotConstraint && !input.slotConstraint(cand, slot, state.items)) continue;
        const items = [...state.items, cand];
        const ids = items.map((it) => it.id);
        // Same set reached in a different order: keep only the better order.
        const setKey = [...ids].sort().join(",");
        const objective = state.objective + Math.log(Math.max(1e-9, score(ids, SLOT_LEVELS[slot])));
        if (seen.has(setKey)) {
          const prev = next.find((n) => [...n.items.map((i) => i.id)].sort().join(",") === setKey);
          if (prev && prev.objective >= objective) continue;
          if (prev) next.splice(next.indexOf(prev), 1);
        }
        seen.add(setKey);
        next.push({ items, objective });
      }
    }
    if (next.length === 0) break;
    next.sort((a, b) => b.objective - a.objective || a.items.map((i) => i.id).join().localeCompare(b.items.map((i) => i.id).join()));
    beam = next.slice(0, BEAM_WIDTH);
  }
  const best = beam[0];
  const coreIds = best.items.map((it) => it.id);

  // 3. Boots: the pair that best completes the build.
  let bootId: string | undefined;
  let bootScore = -Infinity;
  for (const boot of input.bootPool) {
    if (conflicts(boot, best.items)) continue;
    if (input.slotConstraint && !input.slotConstraint(boot, 5, best.items)) continue;
    const s = score([...coreIds, boot.id], BOOT_LEVEL);
    if (s > bootScore + 1e-12 || (Math.abs(s - bootScore) <= 1e-12 && bootId !== undefined && boot.id < bootId)) {
      bootScore = s;
      bootId = boot.id;
    }
  }
  const itemIds = bootId ? [...coreIds, bootId] : coreIds;
  const finalScore = score(itemIds, BOOT_LEVEL);
  return { build: config(itemIds), objective: best.objective + Math.log(Math.max(1e-9, finalScore)), finalScore, evaluations };
}
