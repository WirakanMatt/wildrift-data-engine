import type { Champion, EvaluationResult, SimulatedWPASummary, ThreatProfile, WPAVerdictTag } from "../types";

export function computeSimulatedWPA(
  champion: Champion,
  level: number,
  evalPartial: Omit<EvaluationResult, "wpa">,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 }
): SimulatedWPASummary {
  const clampedLevel = Math.max(1, Math.min(15, level));
  const levelNorm = (clampedLevel - 1) / 14;
  const goldSpent = evalPartial.stats.totalGold;
  const expectedGoldAtLevel = 500 + levelNorm * 13500;

  const threatPenAvg =
    ((threat.enemyArmorPenPct ?? 0) + (threat.enemyMagicPenPct ?? 0)) / 2;
  const burstOverStandard = Math.max(0, (threat.incomingBurst - 2900) / 1700);
  const burstBelowStandard = Math.max(0, (2800 - threat.incomingBurst) / 1600);
  const goldAnchor = Math.max(
    -1.5,
    Math.min(1.5, (goldSpent - expectedGoldAtLevel) / 4000)
  );
  const rawBaseline =
    50 +
    burstBelowStandard * 3.5 -
    burstOverStandard * 14.5 -
    Math.max(0, threatPenAvg - 0.1) * 12 +
    goldAnchor * 0.4;
  const baselineWinProb =
    Math.round(Math.max(5, Math.min(95, rawBaseline)) * 10) / 10;

  const effectiveBenchmarkGold = 0.65 * expectedGoldAtLevel + 0.35 * goldSpent;
  const powerScale = Math.max(0.25, effectiveBenchmarkGold / 14000);
  const archetype = evalPartial.archetype;

  const expectedCombatAtFull =
    archetype === "CritMarksman"
      ? 3400
      : archetype === "ADAssassin" || archetype === "APMage"
      ? 3000
      : archetype === "ADFighter" || archetype === "APBruiser"
      ? 2600
      : archetype === "VanguardTank"
      ? 1300
      : 900;
  const rawCombat =
    evalPartial.comboBurst +
    evalPartial.autoDps * 2.4 +
    evalPartial.dotDps * 3.0;
  const combatRatio = rawCombat / (expectedCombatAtFull * powerScale);
  const combatZ = Math.max(-1.8, Math.min(2.2, (combatRatio - 1.0) * 1.4));

  const isMenacing = threat.incomingBurst >= 3800;
  const survivalMargin =
    evalPartial.hpAfterEnemyBurst / Math.max(1500, evalPartial.stats.maxHP);
  const survivalZ = evalPartial.survivesBurst
    ? (isMenacing ? 0.65 : 0.25) +
      Math.min(0.6, Math.max(0, survivalMargin) * 0.65)
    : (isMenacing ? -0.95 : -0.55) +
      Math.max(-1.0, survivalMargin * 0.65) -
      (!champion.isRanged && isMenacing ? 0.1 : 0);

  const expectedEhpAtFull =
    archetype === "VanguardTank"
      ? 9500
      : archetype === "ADFighter" || archetype === "APBruiser"
      ? 5600
      : archetype === "Enchanter"
      ? 3800
      : 3200;
  const ehpRatio = evalPartial.weightedEHP / (expectedEhpAtFull * powerScale);
  const ehpZ = Math.max(-0.45, Math.min(0.65, (ehpRatio - 1.0) * 0.45));

  const sustainValue =
    evalPartial.stats.vamp * 2.5 +
    (evalPartial.selfShield / Math.max(1500, evalPartial.stats.maxHP)) * 0.9 +
    (evalPartial.healShieldPerSec / 140) * 0.45;
  const sustainZ = Math.min(0.55, sustainValue * 0.45) - 0.08;

  const expectedHaste =
    (archetype === "CritMarksman"
      ? 15
      : archetype === "Enchanter" || archetype === "APMage"
      ? 45
      : 35) * powerScale;
  const hasteZ = Math.max(
    -0.25,
    Math.min(0.4, ((evalPartial.stats.abilityHaste - expectedHaste) / 50) * 0.35)
  );

  const isSupportiveSubclass =
    champion.subclass === "Warden" ||
    champion.subclass === "Enchanter" ||
    archetype === "Enchanter" ||
    archetype === "VanguardTank";
  const expectedTeam = (isSupportiveSubclass ? 180 : 95) * powerScale;
  const teamWeight = isSupportiveSubclass ? 0.85 : 0.35;
  const peelBonus = isSupportiveSubclass
    ? Math.min(0.35, evalPartial.peelScore / 350)
    : Math.min(0.15, evalPartial.peelScore / 500);
  const teamZ =
    Math.max(
      -0.3,
      Math.min(
        0.6,
        ((evalPartial.teamImpactScore - expectedTeam) /
          Math.max(60, expectedTeam)) *
          teamWeight
      )
    ) + peelBonus;

  const combatAtFullRatio = rawCombat / expectedCombatAtFull;
  const ehpAtFullRatio = evalPartial.weightedEHP / expectedEhpAtFull;
  const goldEff =
    goldSpent >= 1000
      ? (combatAtFullRatio + ehpAtFullRatio) /
        2 /
        Math.max(0.3, goldSpent / 14000)
      : 1.0;
  const effBonus =
    goldSpent >= 1000
      ? Math.max(-0.3, Math.min(0.45, (goldEff - 1.0) * 0.35))
      : 0;

  const combatWeight =
    archetype === "Enchanter"
      ? 0.35
      : archetype === "VanguardTank"
      ? 0.45
      : 1.0;
  const totalZ =
    combatZ * combatWeight +
    survivalZ * 1.05 +
    ehpZ * 0.65 +
    sustainZ * 0.6 +
    hasteZ * 0.95 +
    teamZ * 0.8 +
    effBonus -
    evalPartial.stats.warnings.length * 0.25;

  const baseP = Math.max(0.05, Math.min(0.95, baselineWinProb / 100));
  const baseLogit = Math.log(baseP / (1 - baseP));
  const postLogit = baseLogit + totalZ * 0.28;
  const rawPost = 100 / (1 + Math.exp(-postLogit));
  const postBuildWinProb =
    Math.round(Math.max(0, Math.min(100, rawPost)) * 10) / 10;
  const wpaPoints =
    Math.round((postBuildWinProb - baselineWinProb) * 10) / 10;

  let verdictTag: WPAVerdictTag = "Balanced";
  if (
    !evalPartial.survivesBurst &&
    (isMenacing || evalPartial.hpAfterEnemyBurst < -400 || combatZ >= 0.2)
  ) {
    verdictTag = "Win-More / Greed";
  } else if (
    (isMenacing || threat.incomingBurst >= 3500) &&
    evalPartial.survivesBurst &&
    wpaPoints >= 1.5
  ) {
    verdictTag = "High-WPA Counter";
  } else if (wpaPoints >= 3.0 || (effBonus >= 0.15 && wpaPoints >= 1.8)) {
    verdictTag = "Core Spike";
  }

  return {
    baselineWinProb,
    postBuildWinProb,
    wpaPoints,
    verdictTag,
  };
}
