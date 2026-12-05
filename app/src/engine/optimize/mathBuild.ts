import type { CalibrationProfile } from "../matchLog";
import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";
import { searchItems } from "./itemSearch";
import { KEYSTONE_CLOSE_CALL_MARGIN, type KeystoneScore, pageForKeystone, rankKeystones } from "./keystoneCoOpt";
import { type OptimizeCustomOptions, optimizeSingleBuild, resolveRuneSeed } from "./optimizeSingleBuild";
import type { StrategyFocus } from "./strategyTypes";

export interface MathBuildDecision {
  build: BuildConfig;
  /** Every eligible keystone scored on the final items (best first). */
  ranking: KeystoneScore[];
  /** Set when the top two keystones are within KEYSTONE_CLOSE_CALL_MARGIN: show both to the player. */
  closeCall?: { runnerUpId: string; margin: number };
  objective: number;
  evaluations: number;
}

export interface MathBuildInput {
  champion: Champion;
  archetype: ChampionArchetype;
  focus: StrategyFocus;
  corePool: Item[];
  bootPool: Item[];
  allItems: Item[];
  allRunes: Rune[];
  target: TargetDummy;
  threat: ThreatProfile;
  seed: { keystoneId: string; keystoneStacks: number; runePage: RunePage };
  slotConstraint?: OptimizeCustomOptions["slotConstraint"];
}

function stacksFor(keystone: Rune): number {
  // Dark Harvest stacks are banked souls; a fresh build starts with none.
  return keystone.id === "dark_harvest" ? 1 : keystone.maxStacks;
}

/**
 * Items and keystone from one objective (calc/keystoneWindows fight windows):
 * 1. search items with the seed keystone;
 * 2. rank every eligible keystone on those items;
 * 3. if another keystone wins, search items again with it and keep the better build.
 * No champion lists, no item lists, no score bonuses.
 */
export function optimizeBuildMath(input: MathBuildInput): MathBuildDecision {
  const { champion, archetype, focus, allItems, allRunes, target, threat } = input;
  const run = (keystoneId: string, keystoneStacks: number, runePage: RunePage) =>
    searchItems({ ...input, keystoneId, keystoneStacks, runePage });

  const first = run(input.seed.keystoneId, input.seed.keystoneStacks, input.seed.runePage);
  let best = first;
  let evaluations = first.evaluations;
  const firstRanking = rankKeystones(champion, archetype, focus, first.build, allItems, allRunes, target, threat);
  const winner = allRunes.find((r) => r.id === firstRanking[0]?.keystoneId);
  if (winner && winner.id !== first.build.keystoneId) {
    const second = run(winner.id, stacksFor(winner), pageForKeystone(winner, input.seed.runePage, allRunes));
    evaluations += second.evaluations;
    if (second.objective > first.objective) best = second;
  }
  // Final keystone: the window-score winner on the chosen items.
  const ranking = rankKeystones(champion, archetype, focus, best.build, allItems, allRunes, target, threat);
  const top = allRunes.find((r) => r.id === ranking[0]?.keystoneId);
  const build: BuildConfig = top && top.id !== best.build.keystoneId
    ? { ...best.build, keystoneId: top.id, keystoneStacks: stacksFor(top), runePage: pageForKeystone(top, best.build.runePage, allRunes) }
    : best.build;
  const runnerUp = ranking[1];
  const margin = ranking[0] && runnerUp ? ranking[0].score / runnerUp.score - 1 : Infinity;
  return {
    build,
    ranking,
    closeCall: runnerUp && margin < KEYSTONE_CLOSE_CALL_MARGIN ? { runnerUpId: runnerUp.keystoneId, margin } : undefined,
    objective: best.objective,
    evaluations,
  };
}

/**
 * Experimental rule-free engine (opt-in, `engine: "math"`). Not the default:
 * on the owner's observed Global 7.3 builds it agrees less than the rule engine
 * (see __fixtures__/observed_builds_global73.json and docs/reliability-audit.md).
 * Enchanters always use the rule engine until ally heal/shield value is modeled.
 * `customScorer`, `bootFilterArchetype` and `enforceBruiserFloors` are ignored here.
 */
export function optimizeSingleBuildMath(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  corePool: Item[],
  bootPool: Item[],
  allItems: Item[],
  allRunes: Rune[],
  evalTarget: TargetDummy,
  evalThreat: ThreatProfile,
  isManaless: boolean,
  options: OptimizeCustomOptions = {},
  calibration?: CalibrationProfile
): BuildConfig {
  if (archetype === "Enchanter") {
    return optimizeSingleBuild(champion, archetype, focus, corePool, bootPool, allItems, allRunes, evalTarget, evalThreat, isManaless, options, calibration);
  }
  const seed = resolveRuneSeed(champion, archetype, focus, isManaless, allRunes, options.runeOverride);
  const common = { champion, archetype, focus, corePool, bootPool, allItems, allRunes, target: evalTarget, threat: evalThreat, slotConstraint: options.slotConstraint };
  if (options.runeOverride) {
    return searchItems({ ...common, ...seed }).build;
  }
  return optimizeBuildMath({ ...common, seed }).build;
}
