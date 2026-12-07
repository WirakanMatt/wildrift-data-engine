import { evaluateBuild } from "./calculator";
import type {
  BuildConfig,
  Champion,
  EvaluationResult,
  Item,
  Rune,
  TargetDummy,
} from "./types";

export interface SpikeStage {
  label: string;
  itemCount: number;
  level: number;
  dummy: TargetDummy;
  evalA: EvaluationResult;
  evalB: EvaluationResult;
}

const STAGE_SPECS: Array<{
  label: string;
  itemCount: number;
  level: number;
  scaleDummy: (base: TargetDummy) => TargetDummy;
}> = [
  {
    label: "1 Item (Early)",
    itemCount: 1,
    level: 7,
    scaleDummy: (d) => ({
      maxHP: Math.round(d.maxHP * 0.52),
      bonusHP: Math.round(d.bonusHP * 0.2),
      armor: Math.round(d.armor * 0.5),
      mr: Math.round(d.mr * 0.65),
    }),
  },
  {
    label: "2 Items (Mid)",
    itemCount: 2,
    level: 10,
    scaleDummy: (d) => ({
      maxHP: Math.round(d.maxHP * 0.72),
      bonusHP: Math.round(d.bonusHP * 0.5),
      armor: Math.round(d.armor * 0.72),
      mr: Math.round(d.mr * 0.8),
    }),
  },
  {
    label: "3 Items (Core Spike)",
    itemCount: 3,
    level: 13,
    scaleDummy: (d) => ({
      maxHP: Math.round(d.maxHP * 0.88),
      bonusHP: Math.round(d.bonusHP * 0.8),
      armor: Math.round(d.armor * 0.88),
      mr: Math.round(d.mr * 0.92),
    }),
  },
  {
    label: "Full Build (Late)",
    itemCount: 6,
    level: 15,
    scaleDummy: (d) => d,
  },
];

export function computePowerSpikes(
  champion: Champion,
  buildA: BuildConfig,
  buildB: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  targetDummy: TargetDummy,
  scaleTargetByPhase: boolean
): SpikeStage[] {
  return STAGE_SPECS.map((stage) => {
    const dummy = scaleTargetByPhase ? stage.scaleDummy(targetDummy) : targetDummy;
    const sliceA: BuildConfig = {
      ...buildA,
      itemIds: buildA.itemIds.slice(0, stage.itemCount),
    };
    const sliceB: BuildConfig = {
      ...buildB,
      itemIds: buildB.itemIds.slice(0, stage.itemCount),
    };

    return {
      label: stage.label,
      itemCount: stage.itemCount,
      level: stage.level,
      dummy,
      evalA: evaluateBuild(champion, stage.level, sliceA, allItems, allRunes, dummy),
      evalB: evaluateBuild(champion, stage.level, sliceB, allItems, allRunes, dummy),
    };
  });
}
