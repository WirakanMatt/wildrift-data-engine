import type { CalibrationProfile } from "../matchLog";
import type { Ability, AbilityScaling, BuildConfig, Champion, EvaluationResult, Item, Rune, TargetDummy, ThreatProfile } from "../types";
import { aggregateStats } from "./aggregateStats";
import { inferChampionArchetype } from "./archetype";
import { abilityRankIndex, ultimateRank } from "./abilityRanks";
import { stackTimeUptime } from "./combatConstants";
import { isHybridChampion } from "./hybrid";
import { computeBurnAffinity } from "./kitAnalysis";
import { computeEffectiveResist, getActiveMinorRuneIds, postMitigationMultiplier } from "./mitigation";
import { computeSimulatedWPA } from "./simulatedWpa";
import { synthesizeArchetypeAbilities } from "./synthesizeAbilities";

/** Missing-HP fraction an ability adds (Ambessa R: rank value + per-100 bonus AD / AP). */
export function abilityMissingHpRatio(ab: Ability, rankIdx: number, stats: { bonusAD: number; ap: number }): number {
  const r = (key: keyof AbilityScaling): number => {
    const byRank = ab.scalingByRank?.[key];
    return byRank && byRank.length > 0 ? byRank[Math.min(rankIdx, byRank.length - 1)] : ab.scaling[key] ?? 0;
  };
  return r("targetMissingHP") + (r("targetMissingHPPer100BonusAD") * stats.bonusAD) / 100 + (r("targetMissingHPPer100AP") * stats.ap) / 100;
}

/** Pre-mitigation damage per hit from an ability's ratios at `rankIdx` (base excluded). */
export function abilityRawDamage(
  ab: Ability,
  rankIdx: number,
  stats: { totalAD: number; bonusAD: number; ap: number; bonusHP: number; maxHP: number },
  bonusArmor: number,
  bonusMR: number,
  target: TargetDummy
): number {
  const r = (key: keyof AbilityScaling): number => {
    const byRank = ab.scalingByRank?.[key];
    return byRank && byRank.length > 0 ? byRank[Math.min(rankIdx, byRank.length - 1)] : ab.scaling[key] ?? 0;
  };
  const targetMaxHpPct =
    r("targetMaxHP") +
    (r("targetMaxHPPer100AD") * stats.totalAD) / 100 +
    (r("targetMaxHPPer100BonusAD") * stats.bonusAD) / 100 +
    (r("targetMaxHPPer100AP") * stats.ap) / 100;
  return (
    r("totalAD") * stats.totalAD +
    r("bonusAD") * stats.bonusAD +
    r("ap") * stats.ap +
    r("bonusHP") * stats.bonusHP +
    r("maxHP") * stats.maxHP +
    r("bonusArmor") * bonusArmor +
    r("bonusMR") * bonusMR +
    targetMaxHpPct * target.maxHP +
    r("targetBonusHP") * target.bonusHP +
    (ab.missingHPAfterBase ? 0 : abilityMissingHpRatio(ab, rankIdx, stats) * target.maxHP * (target.missingHPPct ?? 0.5))
  );
}

/** Spellblade items whose CN 7.3 tooltip says physical damage. */
const PHYSICAL_SPELLBLADE_IDS = new Set(["trinity_force", "iceborn_gauntlet", "essence_reaver"]);

export function evaluateBuild(
  champion: Champion,
  level: number,
  build: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 },
  calibration?: CalibrationProfile
): EvaluationResult {
  const itemMap = new Map(allItems.map((i) => [i.id, i]));
  const items = build.itemIds
    .map((id) => itemMap.get(id))
    .filter((i): i is Item => Boolean(i));
  const rune = allRunes.find((r) => r.id === build.keystoneId);
  const activeMinorIds = getActiveMinorRuneIds(build);

  const stats = aggregateStats(
    champion,
    level,
    items,
    rune,
    build.keystoneStacks,
    activeMinorIds
  );

  const archetype = inferChampionArchetype(champion);

  let damageAmp = 1.0;
  let abilityAmp = 1.0;
  let bonusPhysicalProcRaw = 0;
  let bonusMagicProcRaw = 0;
  let hasSunderedSkyCrit = false;
  let hasSpellbladeDoubleOnHit = false;
  let spellbladeHealRaw = 0;
  let spellbladeFlatHealRaw = 0;
  let auraHealMaxManaPct = 0;
  let bonusAllyHealFlat = 0;
  let linkedHealShieldPct = 0;
  let stoneplateShieldRaw = 0;
  let allyShieldActiveRaw = 0;
  let allyShieldActiveCount = 0;
  const activeBursts: Array<{ raw: number; damageType: "physical" | "magic" | "true" }> = [];

  for (const item of items) {
    for (const passive of item.passives ?? []) {
      if (passive.type === "giantSlayer") {
        const ratio = Math.min(1, Math.max(0, target.bonusHP / passive.capBonusHP));
        damageAmp *= 1 + passive.maxBonusPct * ratio;
      } else if (passive.type === "damageAmp") {
        damageAmp *= 1 + passive.pct;
      } else if (passive.type === "abilityDamageAmp") {
        abilityAmp *= 1 + passive.pct;
      } else if (passive.type === "targetMaxHpPhysicalProc") {
        bonusPhysicalProcRaw += target.maxHP * passive.pct;
      } else if (passive.type === "spellbladeMaxHp") {
        const pct = champion.isRanged ? passive.rangedPct : passive.meleePct;
        bonusPhysicalProcRaw += target.maxHP * pct;
      } else if (passive.type === "spellbladeAp") {
        // CN 7.3 tooltips: Trinity Force, Iceborn Gauntlet and Essence Reaver deal bonus PHYSICAL
        // damage (Measured text); Lich Bane and Dusk and Dawn deal magic. The apRatio stored for the
        // physical ones is not an AP ratio (armor / crit), so only the base AD part is counted.
        const physicalSpellblade = PHYSICAL_SPELLBLADE_IDS.has(item.id);
        const raw = physicalSpellblade
          ? stats.baseAD * passive.baseAdMult
          : stats.baseAD * passive.baseAdMult + stats.ap * passive.apRatio;
        if (physicalSpellblade) bonusPhysicalProcRaw += raw;
        else bonusMagicProcRaw += raw;
        if (passive.doubleOnHit) {
          hasSpellbladeDoubleOnHit = true;
        }
        if (passive.healPctOfDmg) {
          spellbladeHealRaw += raw * passive.healPctOfDmg;
        }
        if (passive.healBonusHpPct || passive.healApRatio) {
          spellbladeFlatHealRaw +=
            (passive.healBonusHpPct ?? 0) * stats.bonusHP +
            (passive.healApRatio ?? 0) * stats.ap;
        }
      } else if (passive.type === "guaranteedFirstAutoCrit") {
        hasSunderedSkyCrit = true;
      } else if (passive.type === "auraHealMaxManaPct") {
        auraHealMaxManaPct += passive.pctPerSec;
      } else if (passive.type === "bonusAllyHealFlat") {
        bonusAllyHealFlat += passive.amount;
      } else if (passive.type === "linkedHealShieldPct") {
        linkedHealShieldPct += passive.pct;
      } else if (passive.type === "stoneplateShield") {
        stoneplateShieldRaw +=
          (passive.flat ?? 0) +
          (passive.bonusHpPct ?? 0) * stats.bonusHP +
          (passive.maxHpPct ?? 0) * stats.maxHP;
      } else if (passive.type === "activeBurst") {
        const raw =
          passive.flat +
          (passive.bonusAD ?? 0) * stats.bonusAD +
          (passive.baseAdMult ?? 0) * stats.baseAD +
          (passive.totalAdMult ?? 0) * stats.totalAD +
          (passive.ap ?? 0) * stats.ap;
        activeBursts.push({ raw, damageType: passive.damageType });
      } else if (passive.type === "allyShieldActive") {
        allyShieldActiveRaw +=
          passive.flat +
          (passive.bonusHpRatio ?? 0) * stats.bonusHP +
          (passive.apRatio ?? 0) * stats.ap;
        allyShieldActiveCount += 1;
      }
    }
  }

  const minors = new Set(activeMinorIds);
  if (minors.has("cut_down")) {
    damageAmp *= 1.065;
  }
  if (minors.has("coup_de_grace")) {
    damageAmp *= 1.04;
  }
  if (minors.has("last_stand")) {
    damageAmp *= 1.05;
  }

  if (
    rune?.atMaxStacksDamageAmp &&
    build.keystoneStacks >= rune.maxStacks &&
    rune.maxStacks > 0
  ) {
    damageAmp *=
      1 +
      (champion.isRanged
        ? rune.atMaxStacksDamageAmp.ranged
        : rune.atMaxStacksDamageAmp.melee);
  }

  const effArmor = computeEffectiveResist(
    target.armor,
    0,
    stats.percentArmorReduction,
    stats.percentArmorPen,
    stats.flatArmorPen
  );
  const effMR = computeEffectiveResist(
    target.mr,
    stats.flatMagicReduction ?? 0,
    stats.percentMagicReduction,
    stats.percentMagicPen,
    stats.flatMagicPen
  );

  const physMult = postMitigationMultiplier(effArmor);
  const magicMult = postMitigationMultiplier(effMR);
  const adaptiveMult = stats.ap > stats.bonusAD ? magicMult : physMult;
  const firstStrikeMult =
    rune?.bonusTrueDamagePct && build.keystoneStacks > 0
      ? 1 + rune.bonusTrueDamagePct
      : 1;

  const levelRatio = (Math.max(1, Math.min(15, level)) - 1) / 14;
  const critFactor = 1 + stats.critChance * (stats.critMultiplier - 1);

  let lethalOnHitAuto = 0;
  if (rune?.onHitMaxStackDamage && build.keystoneStacks >= rune.maxStacks) {
    const oh = rune.onHitMaxStackDamage;
    const minD = champion.isRanged ? oh.rangedMin : oh.meleeMin;
    const maxD = champion.isRanged ? oh.rangedMax : oh.meleeMax;
    const bonusAS =
      champion.stats.attackSpeed.ratio > 0
        ? Math.max(
            0,
            (stats.attackSpeed - champion.stats.attackSpeed.base) /
              champion.stats.attackSpeed.ratio
          )
        : 0;
    const asBulletMult = 1 + bonusAS * (champion.isRanged ? 0.33 : 0.5);
    lethalOnHitAuto =
      (minD + (maxD - minD) * levelRatio) *
      asBulletMult *
      adaptiveMult *
      damageAmp *
      firstStrikeMult;
  }

  const brutalAuto = minors.has("brutal")
    ? (5 + 0.06 * stats.bonusAD + 0.03 * stats.ap) *
      adaptiveMult *
      damageAmp *
      firstStrikeMult
    : 0;

  let onHitPerAuto = 0;
  if (champion.kitPassive?.onHitMagic) {
    const kp = champion.kitPassive.onHitMagic;
    const kitRaw = kp.min + (kp.max - kp.min) * levelRatio + kp.apRatio * stats.ap;
    onHitPerAuto += kitRaw * magicMult * damageAmp * firstStrikeMult;
  }
  if (
    champion.passive &&
    (champion.passive.onHitMagicBase !== undefined ||
      champion.passive.onHitMagicApRatio !== undefined)
  ) {
    const p = champion.passive;
    const ultRank = ultimateRank(level);
    const flatPart = p.onHitMagicByUltRank
      ? ultRank > 0
        ? p.onHitMagicByUltRank[Math.min(ultRank, p.onHitMagicByUltRank.length) - 1] ?? 0
        : 0
      : (p.onHitMagicBase ?? 0) + (p.onHitMagicPerLevel ?? 0) * (level - 1);
    // A passive tied to the ultimate does nothing before the ultimate is learned.
    const perHitRaw = p.onHitMagicByUltRank && ultRank <= 0 ? 0 : flatPart + (p.onHitMagicApRatio ?? 0) * stats.ap;
    const freq = p.onHitEveryN && p.onHitEveryN > 1 ? 1 / p.onHitEveryN : 1;
    onHitPerAuto += perHitRaw * freq * magicMult * damageAmp * firstStrikeMult;
  }
  const seenItemGroupsForOnHit = new Set<string>();
  for (const item of items) {
    const blocked = item.uniqueGroups.some((g) => seenItemGroupsForOnHit.has(g));
    for (const g of item.uniqueGroups) seenItemGroupsForOnHit.add(g);
    for (const passive of item.passives ?? []) {
      if (passive.type === "onHitMagic") {
        const raw =
          passive.flat +
          (passive.apRatio ?? 0) * stats.ap +
          (passive.adRatio ?? 0) * stats.bonusAD;
        onHitPerAuto += raw * magicMult * damageAmp * firstStrikeMult;
      } else if (passive.type === "onHitAdaptive") {
        const raw =
          passive.flat +
          passive.adRatio * stats.bonusAD +
          passive.apRatio * stats.ap;
        const mult = stats.ap >= stats.bonusAD ? magicMult : physMult;
        onHitPerAuto += raw * mult * damageAmp * firstStrikeMult;
      } else if (passive.type === "onHitTargetCurrentHpPhysical") {
        const pct = champion.isRanged ? passive.rangedPct : passive.meleePct;
        const raw = target.maxHP * 0.65 * pct;
        onHitPerAuto += raw * physMult * damageAmp * firstStrikeMult;
      } else if (passive.type === "terminusStacks" && !blocked) {
        onHitPerAuto += passive.onHitMagic * stackTimeUptime(champion, stats.attackSpeed) * magicMult * damageAmp * firstStrikeMult;
      }
    }
  }

  const avgAutoDamage =
    stats.totalAD * critFactor * physMult * damageAmp * firstStrikeMult +
    lethalOnHitAuto +
    brutalAuto +
    onHitPerAuto;
  const autoDps =
    (avgAutoDamage + (hasSpellbladeDoubleOnHit ? 0.25 * onHitPerAuto : 0)) *
    stats.attackSpeed;

  const sunderedExtraRaw = hasSunderedSkyCrit
    ? stats.totalAD * (stats.critMultiplier - 1) * (1 - stats.critChance)
    : 0;

  let comboBurst =
    (bonusPhysicalProcRaw + sunderedExtraRaw) * physMult * damageAmp * firstStrikeMult +
    bonusMagicProcRaw * magicMult * damageAmp * firstStrikeMult;

  for (const aburst of activeBursts) {
    const abMult =
      aburst.damageType === "physical"
        ? physMult
        : aburst.damageType === "magic"
        ? magicMult
        : 1;
    comboBurst += aburst.raw * abMult * damageAmp * firstStrikeMult;
  }

  if (rune?.procDamage && (build.keystoneStacks > 0 || rune.maxStacks === 0)) {
    const pd = rune.procDamage;
    const stacks = Math.min(build.keystoneStacks, rune.maxStacks);
    const rawProc =
      pd.min +
      (pd.max - pd.min) * levelRatio +
      (pd.perStack ?? 0) * stacks +
      (pd.bonusAD ?? 0) * stats.bonusAD +
      (pd.ap ?? 0) * stats.ap +
      (pd.bonusHP ?? 0) * stats.bonusHP;
    const procResMult =
      pd.damageType === "physical"
        ? physMult
        : pd.damageType === "magic"
        ? magicMult
        : pd.damageType === "true"
        ? 1
        : adaptiveMult;
    comboBurst += rawProc * procResMult * damageAmp * firstStrikeMult;
  } else if (
    (rune?.id === "ice_overlord" ||
      rune?.id === "glacial_augment" ||
      rune?.id === "aftershock") &&
    build.keystoneStacks > 0
  ) {
    const rawProc = 15 + 85 * levelRatio + 0.05 * stats.bonusHP;
    comboBurst += rawProc * magicMult * damageAmp * firstStrikeMult;
  }

  if (rune?.graspMaxHpPct && build.keystoneStacks > 0) {
    comboBurst +=
      stats.maxHP *
      rune.graspMaxHpPct *
      (champion.isRanged ? 0.4 : 1) *
      magicMult *
      damageAmp *
      firstStrikeMult;
  }

  if (minors.has("sudden_impact")) {
    comboBurst += 13 + (level - 1) * 2.5;
  }
  if (minors.has("cheap_shot")) {
    comboBurst += 10 + (level - 1) * 2.5;
  }
  if (minors.has("scorch")) {
    comboBurst += (24 + (level - 1) * 1.28) * magicMult * damageAmp * firstStrikeMult;
  }
  if (minors.has("empowered_attack")) {
    comboBurst += (35 + level) * adaptiveMult * damageAmp * firstStrikeMult;
  }
  if (minors.has("chain_assault")) {
    comboBurst += (35 + level) * adaptiveMult * damageAmp * firstStrikeMult;
  }

  const activeAbilities =
    champion.abilities.length > 0
      ? champion.abilities
      : synthesizeArchetypeAbilities(champion);

  const feint = champion.passive?.mechanics?.feint;
  const bonusArmor = stats.bonusArmor ?? 0;
  const bonusMR = stats.bonusMR ?? 0;
  const abilityBreakdown = activeAbilities.map((ab) => {
    const rankIdx = abilityRankIndex(ab, level, champion.skillOrder, champion.skillSchedule);
    if (rankIdx < 0) {
      // Not unlocked yet at this level (e.g. the ultimate before level 5).
      return { id: ab.id, name: ab.name, damage: 0, cooldown: ab.cooldown[0] ?? 1 };
    }
    const base = ab.base[rankIdx] ?? 0;
    let rawPerHit = abilityRawDamage(ab, rankIdx, stats, bonusArmor, bonusMR, target) + base;

    const hitMultiplier = ab.canCrit ? critFactor : 1;
    const resistMult =
      ab.damageType === "physical"
        ? physMult
        : ab.damageType === "magic"
        ? magicMult
        : 1;
    const missingRate = abilityMissingHpRatio(ab, rankIdx, stats);
    const assumedMissing = target.maxHP * (target.missingHPPct ?? 0.5);
    // The part of the hit that does not depend on how hurt the target is (the fight simulator re-adds the live missing-HP term).
    const fixedRaw = ab.missingHPAfterBase ? rawPerHit : rawPerHit - missingRate * assumedMissing;
    const fixedDealtPerHit = fixedRaw * resistMult * damageAmp * abilityAmp;
    if (ab.missingHPAfterBase) {
      // Measured (Ambessa R, Practice Tool 2026-12-06): the missing-HP term sees the HP this cast's own
      // base damage already removed, and passes through the resists again.
      rawPerHit += missingRate * (assumedMissing + fixedDealtPerHit);
    }

    const battleZealMult =
      minors.has("battle_zeal") &&
      !ab.id.includes("_r") &&
      !ab.id.includes("ult")
        ? 1.042
        : 1;

    const totalDamage =
      rawPerHit *
      ab.hits *
      hitMultiplier *
      resistMult *
      damageAmp *
      abilityAmp *
      battleZealMult *
      firstStrikeMult;

    comboBurst += totalDamage;

    const baseCd = ab.cooldown[Math.min(rankIdx, ab.cooldown.length - 1)] ?? 1;
    const effectiveCd = baseCd / (1 + stats.abilityHaste / 100);

    const perHitFactor = hitMultiplier * resistMult * damageAmp * abilityAmp * battleZealMult * firstStrikeMult;
    return {
      id: ab.id,
      name: ab.name,
      damage: totalDamage,
      cooldown: effectiveCd,
      baseCooldown: baseCd,
      ...(missingRate > 0
        ? {
            missing: {
              fixedDamage: fixedRaw * ab.hits * perHitFactor,
              rate: missingRate,
              factor: ab.hits * perHitFactor,
              afterBase: Boolean(ab.missingHPAfterBase),
              fixedDealt: fixedDealtPerHit * ab.hits,
            },
          }
        : {}),
    };
  });

  const onHitComboEligible =
    archetype === "ADFighter" ||
    archetype === "APBruiser" ||
    archetype === "CritMarksman" ||
    isHybridChampion(champion);
  // On-hit damage folded into comboBurst (two autos, plus a spellblade double hit). The fight simulator
  // already deals on-hit damage on every auto, so it subtracts this share from its proc burst.
  let onHitComboContribution = 0;
  if (onHitComboEligible && onHitPerAuto > 0) {
    onHitComboContribution += onHitPerAuto * 2;
  }
  if (hasSpellbladeDoubleOnHit && onHitPerAuto > 0) {
    onHitComboContribution += onHitPerAuto;
  }
  comboBurst += onHitComboContribution;
  const passiveMech = champion.passive?.mechanics;
  if (
    passiveMech?.targetMaxHpProcPct ||
    passiveMech?.allOutBonusResistMaxHpRatio
  ) {
    const bonusResists = (stats.bonusArmor ?? 0) + (stats.bonusMR ?? 0);
    const pctTargetMaxHp =
      (passiveMech.targetMaxHpProcPct ?? 0) +
      (passiveMech.allOutBonusResistMaxHpRatio ?? 0) * bonusResists;
    comboBurst +=
      target.maxHP * pctTargetMaxHp * 2 * physMult * damageAmp * firstStrikeMult;
  }

  // Burn DoT, Immolate Aura & Drain Aura DPS
  let rawBurnDotDps = 0;
  let rawImmolateDps = 0;
  let rawDrainDps = 0;
  let drainHealFromAura = 0;
  const seenDotGroups = new Set<string>();
  for (const item of items) {
    if (item.rangedOnly && !champion.isRanged) continue;
    if (item.meleeOnly && champion.isRanged) continue;
    const blocked = item.uniqueGroups.some((g) => seenDotGroups.has(g));
    for (const g of item.uniqueGroups) seenDotGroups.add(g);
    if (blocked) continue;
    for (const passive of item.passives ?? []) {
      if (passive.type === "burnDot") {
        rawBurnDotDps +=
          (passive.baseDps ?? 0) +
          (passive.apDpsRatio ?? 0) * stats.ap +
          (passive.targetMaxHpPerSec ?? 0) * target.maxHP;
      } else if (passive.type === "immolateAura") {
        const baseDps =
          passive.baseDpsMin +
          (passive.baseDpsMax - passive.baseDpsMin) * levelRatio;
        rawImmolateDps += baseDps + passive.bonusHpDpsRatio * stats.bonusHP;
      } else if (passive.type === "drainAura") {
        const interval = Math.max(1, passive.intervalSec);
        const rawPerSec = (passive.bonusHpRatio * stats.bonusHP) / interval;
        rawDrainDps += rawPerSec;
        const drainDmgPerSec = rawPerSec * magicMult * damageAmp;
        drainHealFromAura +=
          drainDmgPerSec * passive.healMult * 4 * (1 + stats.healShieldPower);
      }
    }
  }
  const burnAffinity = computeBurnAffinity(champion, archetype);
  const burnUptime = 0.45 + 0.55 * burnAffinity;
  const dotDps =
    (rawBurnDotDps + rawImmolateDps + rawDrainDps) *
    magicMult *
    damageAmp *
    burnUptime;
  const dotBurstContribution = dotDps * (burnAffinity >= 0.75 ? 4.0 : 2.5);
  comboBurst += dotBurstContribution;

  const shieldDef = champion.kitPassive?.selfShield;
  let abilitySelfShieldRaw = 0;
  for (const ab of activeAbilities) {
    if (ab.selfShield) {
      abilitySelfShieldRaw +=
        (ab.selfShield.flat ?? 0) +
        (ab.selfShield.maxHpRatio ?? 0) * stats.maxHP +
        (ab.selfShield.bonusHpRatio ?? 0) * stats.bonusHP +
        (ab.selfShield.ap ?? 0) * stats.ap +
        (ab.selfShield.bonusAD ?? 0) * stats.bonusAD;
    }
  }
  const rawSelfShield =
    (shieldDef
      ? (shieldDef.flat ?? 0) +
        (shieldDef.maxHpRatio ?? 0) * stats.maxHP +
        (shieldDef.bonusHpRatio ?? 0) * stats.bonusHP +
        (shieldDef.apRatio ?? 0) * stats.ap
      : 0) + abilitySelfShieldRaw;
  const selfShield = (rawSelfShield + stoneplateShieldRaw) * (1 + stats.healShieldPower);

  const enemyArPen = Math.max(0, Math.min(0.6, threat.enemyArmorPenPct ?? 0));
  const enemyMrPen = Math.max(0, Math.min(0.6, threat.enemyMagicPenPct ?? 0));
  const effSelfArmor = Math.max(0, stats.armor * (1 - enemyArPen));
  const effSelfMR = Math.max(0, stats.mr * (1 - enemyMrPen));

  const spellbladeCombatHeal =
    (spellbladeHealRaw * magicMult * damageAmp * firstStrikeMult +
      spellbladeFlatHealRaw) *
    2 *
    (1 + stats.healShieldPower);
  const effectiveHPBase =
    stats.maxHP + selfShield + spellbladeCombatHeal + drainHealFromAura;
  const effectivePhysicalHP = effectiveHPBase * (1 + effSelfArmor / 100);
  const effectiveMagicHP = effectiveHPBase * (1 + effSelfMR / 100);

  const rawMagic = Math.max(0, Math.min(1, threat.magicShare));
  const rawPhys =
    threat.physicalShare !== undefined
      ? Math.max(0, Math.min(1, threat.physicalShare))
      : 1 - rawMagic;
  const shareSum = rawPhys + rawMagic || 1;
  const physWeight = rawPhys / shareSum;
  const magicWeight = rawMagic / shareSum;

  const physTakenRatio = 100 / (100 + effSelfArmor);
  const magicTakenRatio = 100 / (100 + effSelfMR);
  const blendedTakenRatio =
    physWeight * physTakenRatio + magicWeight * magicTakenRatio;

  const weightedEHP = effectiveHPBase / blendedTakenRatio;
  const hpAfterEnemyBurst =
    effectiveHPBase - threat.incomingBurst * blendedTakenRatio;
  const survivesBurst = hpAfterEnemyBurst > 0;
  const goldK = stats.totalGold > 0 ? stats.totalGold / 1000 : 1;

  // Heal & Shield Output
  const aeryBonus =
    rune?.id === "aery" ? 20 + level * 5.3 + stats.ap * 0.15 : 0;
  const guardianBonus =
    rune?.id === "guardian"
      ? 40 + level * 8.5 + stats.bonusHP * 0.06 + stats.ap * 0.15
      : 0;
  const colossusBonus = minors.has("courage_of_the_colossus")
    ? 25 + (level - 1) * 1.4 + stats.maxHP * 0.01
    : 0;
  const fontOfLifeBonus = minors.has("font_of_life")
    ? 25 + level * 2.0 + stats.maxHP * 0.02
    : 0;

  let healShieldRotation = 0;
  if (archetype === "Enchanter") {
    const baseEnchanter = 140 + level * 22 + stats.ap * 0.95;
    const rawRotation =
      baseEnchanter +
      aeryBonus +
      guardianBonus +
      fontOfLifeBonus +
      bonusAllyHealFlat +
      allyShieldActiveRaw;
    healShieldRotation =
      rawRotation * (1 + linkedHealShieldPct) * (1 + stats.healShieldPower) +
      auraHealMaxManaPct * stats.maxMana * 4;
  } else if (archetype === "VanguardTank") {
    const hasTwinguard = items.some((i) => i.id === "amaranths_twinguard");
    const twinguardSust = hasTwinguard ? 50 + stats.bonusHP * 0.04 : 0;
    const tankBase = 35 + stats.bonusHP * 0.04 + stats.ap * 0.2;
    const rawTank =
      tankBase +
      guardianBonus +
      colossusBonus +
      fontOfLifeBonus +
      twinguardSust +
      bonusAllyHealFlat +
      allyShieldActiveRaw;
    healShieldRotation =
      rawTank * (1 + linkedHealShieldPct) * (1 + stats.healShieldPower) +
      auraHealMaxManaPct * stats.maxMana * 4;
  } else if (
    bonusAllyHealFlat > 0 ||
    allyShieldActiveRaw > 0 ||
    guardianBonus > 0 ||
    fontOfLifeBonus > 0
  ) {
    healShieldRotation =
      (guardianBonus + fontOfLifeBonus + bonusAllyHealFlat + allyShieldActiveRaw) *
      (1 + linkedHealShieldPct) *
      (1 + stats.healShieldPower) +
      auraHealMaxManaPct * stats.maxMana * 4;
  }

  const cycleSeconds =
    archetype === "VanguardTank"
      ? 10 / (1 + stats.abilityHaste / 100)
      : 8 / (1 + stats.abilityHaste / 100);
  const healShieldPerSec = healShieldRotation > 0 ? healShieldRotation / cycleSeconds : 0;

  // Peel & CC Uptime Score
  const peelTagWeights: Record<string, number> = {
    "Slow / Peel": 12,
    "Peel / CC": 14,
    "Peel / AS Slow": 15,
    "Ally Heal / Shield": 12,
    "Anti-Heal": 10,
    "Anti-Shield": 10,
    "Team Shred": 12,
    "Team Damage Amp": 12,
    "Ally Buff": 12,
    "AoE Team Heal": 12,
  };
  let tagPeel = 0;
  for (const tag of stats.utilityTags) {
    tagPeel += peelTagWeights[tag] ?? 0;
  }
  const activeShieldPeel = allyShieldActiveCount * 14;
  const peelScore = stats.cdrPct * 110 + stats.tenacity * 35 + tagPeel + activeShieldPeel;

  // Team Impact Score
  const itemTeamImpact = items.reduce(
    (sum, it) => sum + (it.teamImpactBonus ?? 0),
    0
  );
  const teamImpactScore =
    itemTeamImpact +
    peelScore * 0.65 +
    healShieldPerSec * 0.35 +
    weightedEHP / 220 +
    comboBurst / 120;

  const allyHealingAndShielding = Math.max(0, healShieldPerSec * 20);
  const effectiveCombatHealing = Math.max(
    0,
    (comboBurst + autoDps * 4) * stats.vamp + spellbladeCombatHeal + drainHealFromAura
  );
  const statMultiplierDamage = Math.max(
    0,
    abilityBreakdown.reduce((sum, ability) => sum + ability.damage, 0) +
      stats.totalAD * critFactor * physMult * damageAmp * firstStrikeMult
  );
  const directProcDamage = Math.max(0, comboBurst - statMultiplierDamage);
  // A 20-minute match is not a 1,200-second target dummy. Account for the short,
  // interrupted windows in which a champion is actually hitting enemy champions.
  // The range is deliberately role- and kit-weighted: carries get more windows,
  // while tanks/supports create value through utility rather than raw damage.
  const fightWeights = champion.subclass === "Assassin"
    ? [0.75, 0.2, 0.05]
    : champion.subclass === "Diver"
      ? [0.35, 0.45, 0.2]
      : champion.subclass === "Juggernaut"
        ? [0.15, 0.45, 0.4]
        : archetype === "CritMarksman"
          ? [0.1, 0.25, 0.65]
          : [0.3, 0.4, 0.3];
  const weightedFightSeconds = 2 * fightWeights[0] + 5 * fightWeights[1] + 10 * fightWeights[2];
  const activeCombatSeconds = archetype === "VanguardTank" ? 50 : archetype === "Enchanter" ? 46 : champion.isRanged ? 58 : 62;
  const combatRotationDps = Math.max(0, autoDps + dotDps + comboBurst / weightedFightSeconds);
  const roleCalibration =
    archetype === "VanguardTank"
      ? 0.66
      : archetype === "Enchanter"
        ? 0.62
        : champion.isRanged
          ? 0.78
          : 0.84;
  const rawProjected20MinDamage = Math.max(
    0,
    combatRotationDps * activeCombatSeconds * roleCalibration
  );
  const isKsante = champion.id.toLowerCase() === "ksante" || champion.id.toLowerCase() === "k_sante";
  const allOutConversion = isKsante
    ? ((stats.bonusArmor ?? 0) + (stats.bonusMR ?? 0)) * 2.8 * activeCombatSeconds * roleCalibration
    : 0;
  const calibrationBucket = champion.subclass === "Enchanter"
    ? "Enchanter"
    : champion.subclass === "Catcher"
      ? "Catcher"
      : champion.championClass === "Tank" || champion.subclass === "Vanguard" || champion.subclass === "Warden"
        ? "Tank"
        : champion.championClass === "Marksman" || champion.subclass === "Marksman"
          ? "Marksman"
          : champion.championClass === "Mage" || ["Burst", "Battlemage", "Artillery"].includes(champion.subclass ?? "")
            ? "Mage"
            : champion.championClass === "Slayer" || ["Assassin", "Skirmisher"].includes(champion.subclass ?? "")
              ? "Slayer"
              : "Fighter";
  const calibrationRow = calibration?.enabled ? calibration.byBucket[calibrationBucket as keyof typeof calibration.byBucket] : undefined;
  const projected20MinDamage = Math.max(
    isKsante ? 18000 : 0,
    (rawProjected20MinDamage + allOutConversion) * (calibrationRow?.damageMultiplier ?? 1)
  );
  const mitigationPct = Math.max(0, Math.min(100, (1 - blendedTakenRatio) * 100));
  const isSupportRole =
    archetype === "Enchanter" ||
    champion.championClass === "Controller" ||
    champion.subclass === "Catcher";
  const isFrontlineRole =
    archetype === "VanguardTank" ||
    champion.championClass === "Tank" ||
    champion.subclass === "Vanguard" ||
    champion.subclass === "Warden";
  let roleImpactScore: number;
  let roleBenchmarkSummary: string;
  if (isFrontlineRole) {
    roleImpactScore =
      (weightedEHP / 8000) * 0.45 +
      (mitigationPct / 55) * 0.25 +
      (peelScore / 100) * 0.3;
    roleBenchmarkSummary = `Frontline benchmark: ${weightedEHP.toFixed(0)} threat-weighted EHP, ${mitigationPct.toFixed(0)}% mitigation, ${peelScore.toFixed(0)} peel.`;
  } else if (isSupportRole) {
    roleImpactScore =
      (allyHealingAndShielding / 500) * 0.35 +
      (stats.healShieldPower / 0.2) * 0.2 +
      (peelScore / 100) * 0.2 +
      (teamImpactScore / 150) * 0.25;
    roleBenchmarkSummary = `Support benchmark: ${allyHealingAndShielding.toFixed(0)} ally heal/shield, ${peelScore.toFixed(0)} peel, ${teamImpactScore.toFixed(0)} team impact.`;
  } else {
    roleImpactScore =
      (projected20MinDamage / 50000) * 0.65 +
      Math.min(1.2, effectiveCombatHealing / 500) * 0.15 +
      Math.min(1.2, weightedEHP / 7000) * 0.2;
    roleBenchmarkSummary = `Carry benchmark: ${projected20MinDamage.toFixed(0)} projected 20-minute damage, ${effectiveCombatHealing.toFixed(0)} combat healing, ${weightedEHP.toFixed(0)} weighted EHP.`;
  }
  const roleImpactGrade: EvaluationResult["roleImpactGrade"] =
    roleImpactScore >= 1.2 ? "S+" : roleImpactScore >= 0.95 ? "S" : roleImpactScore >= 0.68 ? "A" : "B";

  const partialResult: Omit<EvaluationResult, "wpa"> = {
    stats,
    archetype,
    avgAutoDamage,
    autoDps,
    dotDps,
    dotBurstContribution,
    onHitComboContribution,
    onHitPerAuto,
    comboBurst,
    effectivePhysicalHP,
    effectiveMagicHP,
    weightedEHP,
    selfShield,
    hpAfterEnemyBurst,
    survivesBurst,
    burstPer1kGold: comboBurst / goldK,
    ehpPer1kGold: effectivePhysicalHP / goldK,
    healShieldRotation,
    healShieldPerSec,
    allyHealingAndShielding,
    effectiveCombatHealing,
    projected20MinDamage,
    directProcDamage,
    statMultiplierDamage,
    mitigationPct,
    roleImpactGrade,
    roleBenchmarkSummary,
    peelScore,
    teamImpactScore,
    abilityBreakdown,
    feintBonusDamage: feint
      ? (feint.base + feint.perLevel * (level - 1) + feint.bonusADRatio * stats.bonusAD) * critFactor * physMult * damageAmp * firstStrikeMult
      : 0,
  };

  return {
    ...partialResult,
    calibrationApplied: calibrationRow ? { bucket: calibrationBucket, multiplier: calibrationRow.damageMultiplier, sampleSize: calibrationRow.sampleSize } : undefined,
    wpa: computeSimulatedWPA(champion, level, partialResult, threat),
  };
}
