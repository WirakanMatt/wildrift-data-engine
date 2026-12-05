import type { BuildConfig } from "../types";

export function getActiveMinorRuneIds(build: BuildConfig): string[] {
  if (build.runePage) {
    return [
      build.runePage.primaryRow1,
      build.runePage.primaryRow2,
      build.runePage.primaryRow3,
      build.runePage.secondaryRune,
    ].filter(Boolean);
  }
  return build.minorRuneIds ?? [];
}

/**
 * Wild Rift non-linear level growth using Tencent's growthfix1..15 table
 * (0.74x at Lv2 up to 1.26x at Lv15, summing to 14.0x at Lv15).
 * Falls back to linear (level - 1) if growthCurve is omitted.
 */
export function cumulativeGrowthMultiplier(
  level: number,
  growthCurve?: number[]
): number {
  const clamped = Math.max(1, Math.min(15, Math.floor(level)));
  if (!growthCurve || growthCurve.length < clamped) {
    return clamped - 1;
  }
  let sum = 0;
  for (let i = 1; i < clamped; i++) {
    const step = growthCurve[i];
    sum += step > 10 ? step / 10000 : step;
  }
  return sum;
}

export function scaleAtLevel(
  base: number,
  perLevel: number,
  level: number,
  growthCurve?: number[]
): number {
  return base + perLevel * cumulativeGrowthMultiplier(level, growthCurve);
}

/**
 * Applies resistance mitigation strictly in League / Wild Rift order:
 * 1. Flat Reduction -> 2. % Reduction -> 3. % Penetration -> 4. Flat Penetration
 */
export function computeEffectiveResist(
  resist: number,
  flatReduction: number,
  percentReduction: number,
  percentPen: number,
  flatPen: number
): number {
  let eff = resist - flatReduction;
  if (eff > 0) {
    eff *= 1 - percentReduction;
  }
  if (eff > 0) {
    eff *= 1 - percentPen;
    eff = Math.max(0, eff - flatPen);
  }
  return eff;
}

export function postMitigationMultiplier(effectiveResist: number): number {
  if (effectiveResist >= 0) {
    return 100 / (100 + effectiveResist);
  }
  return 2 - 100 / (100 - effectiveResist);
}
