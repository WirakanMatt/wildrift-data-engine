import type { Champion, LevelStatRow } from "../types";
import { MAX_ATTACK_SPEED } from "./combatConstants";
import { cumulativeGrowthMultiplier } from "./mitigation";

export function getChampionLevelTable(champion: Champion): LevelStatRow[] {
  const rows: LevelStatRow[] = [];
  for (let level = 1; level <= 15; level++) {
    const mult = cumulativeGrowthMultiplier(level, champion.growthCurve);
    const rawStep =
      champion.growthCurve && champion.growthCurve.length >= level
        ? champion.growthCurve[level - 1]
        : level === 1
        ? 0
        : 1;
    const growthStep = rawStep > 10 ? rawStep / 10000 : rawStep;
    const bonusASPct =
      (champion.stats.attackSpeed.baseBonusPct ?? 0) +
      champion.stats.attackSpeed.perLevelPct * mult;
    const attackSpeed = Math.min(
      MAX_ATTACK_SPEED,
      champion.stats.attackSpeed.base +
        champion.stats.attackSpeed.ratio * (bonusASPct / 100)
    );

    rows.push({
      level,
      growthStep,
      hp: champion.stats.hp.base + champion.stats.hp.perLevel * mult,
      mana: champion.stats.mana.base + champion.stats.mana.perLevel * mult,
      baseAD: champion.stats.ad.base + champion.stats.ad.perLevel * mult,
      armor: champion.stats.armor.base + champion.stats.armor.perLevel * mult,
      mr: champion.stats.mr.base + champion.stats.mr.perLevel * mult,
      attackSpeed,
    });
  }
  return rows;
}
