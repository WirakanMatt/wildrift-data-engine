import { sliceBuildToItemCount } from "../benchmarkSlice";
import { inferChampionArchetype } from "../calc/archetype";
import { simulateDuel, type FightResult } from "../calc/fightSim";
import type { BuildConfig, Champion, Item, Rune } from "../types";

/**
 * Ranks candidate builds by simulating a 1v1 against a REAL enemy build (not a dummy), with
 * both sides at the same level and item count. Modeled, using fightSim (see docs/calculation-contract.md).
 * It abstains ("close") when the top two builds differ by less than `closeMargin`, because the
 * simulator's timing constants are Estimated and it does not model CC, range or mobility.
 */
export interface DuelCandidate {
  label: string;
  build: BuildConfig;
}

export interface DuelRankRow extends DuelCandidate {
  result: FightResult;
  /** Positive means this build beats the enemy build in the simulated duel. */
  advantage: number;
}

export interface DuelRanking {
  level: number;
  itemCount: number;
  rows: DuelRankRow[];
  best: DuelRankRow | undefined;
  /** True when the best two builds are within the margin: show both, do not pick one confidently. */
  close: boolean;
  unsupported: readonly string[];
}

export const DEFAULT_CLOSE_MARGIN = 0.15;

export function rankBuildsVsEnemy(args: {
  me: Champion;
  enemy: Champion;
  enemyBuild: BuildConfig;
  candidates: DuelCandidate[];
  level: number;
  itemCount: number;
  items: Item[];
  runes: Rune[];
  closeMargin?: number;
}): DuelRanking {
  const { me, enemy, level, itemCount, items, runes } = args;
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const enemySide = {
    champion: enemy,
    level,
    build: sliceBuildToItemCount(args.enemyBuild, itemMap, itemCount),
    archetype: inferChampionArchetype(enemy),
  };
  const rows = args.candidates
    .map<DuelRankRow>((c) => {
      const build = sliceBuildToItemCount(c.build, itemMap, itemCount);
      const mySide = { champion: me, level, build: { ...build, keystoneId: c.build.keystoneId, keystoneStacks: c.build.keystoneStacks, runePage: c.build.runePage }, archetype: inferChampionArchetype(me) };
      const result = simulateDuel(mySide, enemySide, items, runes);
      return { ...c, build: mySide.build, result, advantage: result.advantage };
    })
    .sort((a, b) => b.advantage - a.advantage);
  const margin = args.closeMargin ?? DEFAULT_CLOSE_MARGIN;
  const close = rows.length > 1 && rows[0].advantage - rows[1].advantage < margin;
  return { level, itemCount, rows, best: rows[0], close, unsupported: rows[0]?.result.unsupported ?? [] };
}
