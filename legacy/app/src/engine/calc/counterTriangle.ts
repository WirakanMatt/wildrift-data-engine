import { getCombatSubclass, getSubclassMatchup } from "../taxonomy";
import type { Champion, TargetDummy, ThreatProfile } from "../types";

export interface CounterTriangleContext {
  laneMatchupWeight: number;
  enemyComposition: "Balanced" | "HeavyFrontline" | "DiveAssassin" | "PokeKite";
  ehpWeightMultiplier: number;
  tenacityWeightMultiplier: number;
  burstWeightMultiplier: number;
  sustainedDpsWeightMultiplier: number;
  penShredBonusWeight: number;
  peelWeightMultiplier: number;
  healShieldWeightMultiplier: number;
}

function resolveEnemyComposition(
  threat?: ThreatProfile
): "Balanced" | "HeavyFrontline" | "DiveAssassin" | "PokeKite" {
  if (threat?.enemyComposition) return threat.enemyComposition;
  const burst = threat?.incomingBurst ?? 0;
  if (burst >= 4200) return "DiveAssassin";
  if (burst >= 3500) return "PokeKite";
  return "Balanced";
}

export function computeCounterTriangleContext(
  champion: Champion,
  target: TargetDummy,
  threat?: ThreatProfile
): CounterTriangleContext {
  const comp = resolveEnemyComposition(threat);
  const subclass = getCombatSubclass(champion);
  const burst = threat?.incomingBurst ?? 0;

  let ehpWeightMultiplier = 1.0;
  let tenacityWeightMultiplier = 1.0;
  let burstWeightMultiplier = 1.0;
  let sustainedDpsWeightMultiplier = 1.0;
  let penShredBonusWeight = 0;
  let peelWeightMultiplier = 1.0;
  let healShieldWeightMultiplier = 1.0;

  if (subclass === "Juggernaut" || subclass === "Vanguard") {
    if (comp === "PokeKite" || burst >= 3500) {
      ehpWeightMultiplier = burst >= 4200 ? 1.45 : 1.3;
      tenacityWeightMultiplier = 1.5;
    }
  } else if (subclass === "Diver" || subclass === "Assassin") {
    if (target.maxHP < 2600) {
      burstWeightMultiplier = 1.3;
      penShredBonusWeight = 120;
    }
  } else if (subclass === "Skirmisher" || subclass === "Battlemage") {
    if (target.maxHP >= 3000 || comp === "HeavyFrontline") {
      sustainedDpsWeightMultiplier = 1.35;
      penShredBonusWeight = 160;
    }
  } else if (subclass === "Warden" || subclass === "Enchanter") {
    if (comp === "DiveAssassin" || burst >= 3500) {
      peelWeightMultiplier = 1.35;
      healShieldWeightMultiplier = 1.35;
      ehpWeightMultiplier = 1.25;
    }
  }

  return {
    laneMatchupWeight: threat?.enemyLaner ? getSubclassMatchup(champion, threat.enemyLaner).weight : 0,
    enemyComposition: comp,
    ehpWeightMultiplier,
    tenacityWeightMultiplier,
    burstWeightMultiplier,
    sustainedDpsWeightMultiplier,
    penShredBonusWeight,
    peelWeightMultiplier,
    healShieldWeightMultiplier,
  };
}
