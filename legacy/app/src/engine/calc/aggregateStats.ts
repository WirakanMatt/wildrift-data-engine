import { ultimateRank } from "./abilityRanks";
import type { Champion, ComputedStats, Item, Rune } from "../types";
import { BASE_CRIT_MULTIPLIER, CRIT_DAMAGE_MODIFIERS, MAX_ATTACK_SPEED } from "./combatConstants";
import { computeBurnAffinity } from "./kitAnalysis";
import { cumulativeGrowthMultiplier, scaleAtLevel } from "./mitigation";

export function aggregateStats(
  champion: Champion,
  level: number,
  items: Item[],
  rune: Rune | undefined,
  runeStacks: number,
  minorRuneIds: string[] = []
): ComputedStats {
  const warnings: string[] = [];
  const seenGroups = new Set<string>();
  const minorSet = new Set(minorRuneIds);

  const growthMult = cumulativeGrowthMultiplier(level, champion.growthCurve);
  const baseHP = scaleAtLevel(
    champion.stats.hp.base,
    champion.stats.hp.perLevel,
    level,
    champion.growthCurve
  );
  const baseMana = scaleAtLevel(
    champion.stats.mana.base,
    champion.stats.mana.perLevel,
    level,
    champion.growthCurve
  );
  const baseAD = scaleAtLevel(
    champion.stats.ad.base,
    champion.stats.ad.perLevel,
    level,
    champion.growthCurve
  );
  const baseArmor = scaleAtLevel(
    champion.stats.armor.base,
    champion.stats.armor.perLevel,
    level,
    champion.growthCurve
  );
  const baseMR = scaleAtLevel(
    champion.stats.mr.base,
    champion.stats.mr.perLevel,
    level,
    champion.growthCurve
  );

  let totalGold = 0;
  let bonusHP = 0;
  let bonusMana = 0;
  let bonusAD = 0;
  let ap = 0;
  let bonusArmor = 0;
  let bonusMR = 0;
  let bonusASPct =
    (champion.stats.attackSpeed.baseBonusPct ?? 0) +
    champion.stats.attackSpeed.perLevelPct * growthMult;
  let abilityHaste = 0;
  let critChance = 0;
  let bonusCritMult = 0;
  let flatArmorPen = 0;
  let flatMagicPen = 0;

  let armRedRemain = 1;
  let armPenRemain = 1;
  let mrRedRemain = 1;
  let mrPenRemain = 1;
  let tenacityRemain = 1;
  let vamp = 0;
  let abilityVamp = 0;
  let healShieldPower = 0;
  const utilitySet = new Set<string>();
  const unblockedItems: Item[] = [];

  for (const item of items) {
    totalGold += item.cost;

    if (item.rangedOnly && !champion.isRanged) {
      warnings.push(`${item.name} is Ranged-Only and cannot be built on ${champion.name}.`);
      continue;
    }
    if (item.meleeOnly && champion.isRanged) {
      warnings.push(`${item.name} is Melee-Only and cannot be built on ${champion.name}.`);
      continue;
    }

    let blockedByUnique = false;
    for (const group of item.uniqueGroups) {
      if (seenGroups.has(group)) {
        warnings.push(`Duplicate unique group "${group}" from ${item.name} ignored.`);
        blockedByUnique = true;
      } else {
        seenGroups.add(group);
      }
    }
    for (const tag of item.utilityTags ?? []) {
      utilitySet.add(tag);
    }

    const s = item.stats;
    bonusHP += s.hp ?? 0;
    bonusMana += s.mana ?? 0;
    bonusAD += s.ad ?? 0;
    ap += s.ap ?? 0;
    bonusArmor += s.armor ?? 0;
    bonusMR += s.mr ?? 0;
    bonusASPct += s.attackSpeedPct ?? 0;
    abilityHaste += s.abilityHaste ?? 0;
    critChance += s.critChance ?? 0;
    flatArmorPen += s.flatArmorPen ?? 0;
    flatMagicPen += s.flatMagicPen ?? 0;
    vamp += s.vamp ?? 0;
    healShieldPower += s.healShieldPower ?? 0;

    if (!blockedByUnique) {
      bonusCritMult += s.bonusCritMultiplier ?? 0;
      if (s.percentArmorReduction) armRedRemain *= 1 - s.percentArmorReduction;
      if (s.percentArmorPen) armPenRemain *= 1 - s.percentArmorPen;
      if (s.percentMagicReduction) mrRedRemain *= 1 - s.percentMagicReduction;
      if (s.percentMagicPen) mrPenRemain *= 1 - s.percentMagicPen;
      if (s.tenacity) tenacityRemain *= 1 - s.tenacity;
      unblockedItems.push(item);
    }
  }

  // Minor rune flat mana/HP added before stat conversions
  if (minorSet.has("manaflow_band")) {
    bonusMana += 300;
  }
  if (minorSet.has("overgrowth")) {
    bonusHP += 180 * (level / 15);
  }

  // Pass 2: Stat Conversions (run AFTER flat item & rune mana/HP are summed)
  const maxMana = baseMana + bonusMana;
  for (const item of items) {
    for (const conv of item.conversions ?? []) {
      const sourceVal = conv.from === "maxMana" ? maxMana : bonusHP;
      if (conv.to === "ad") bonusAD += sourceVal * conv.ratio;
      if (conv.to === "ap") ap += sourceVal * conv.ratio;
      if (conv.to === "healShieldPower") healShieldPower += sourceVal * conv.ratio;
    }
  }

  // Pass 3: Keystone & Minor Rune Stats
  if (rune) {
    if (rune.bonusAbilityHaste) {
      abilityHaste += rune.bonusAbilityHaste;
    }
    if (
      (rune.bonusResistFlat ||
        rune.id === "ice_overlord" ||
        rune.id === "glacial_augment" ||
        rune.id === "aftershock") &&
      runeStacks > 0 &&
      // Ice Overlord triggers on immobilizing a champion; no hard CC, no shield.
      !(rune.id === "ice_overlord" && (champion.hardCC === false || (champion.hardCCSlots?.length === 0 && !champion.conditionalCCSlots?.length)))
    ) {
      const flatRes = rune.bonusResistFlat ?? 35;
      const bonusPct =
        rune.id === "ice_overlord" ||
        rune.id === "glacial_augment" ||
        rune.id === "aftershock"
          ? 0.75
          : 0;
      bonusArmor += flatRes + bonusArmor * bonusPct;
      bonusMR += flatRes + bonusMR * bonusPct;
    }
    if (rune.energizedAttackSpeedPct && runeStacks > 0) {
      bonusASPct += rune.energizedAttackSpeedPct * 0.25;
    }

    if (runeStacks > 0) {
      const stacks = Math.min(runeStacks, rune.maxStacks);
      const levelRatio = (level - 1) / 14;

      if (rune.perStackAdaptiveAD && rune.perStackAdaptiveAP) {
        const preferAP = ap > bonusAD;
        if (preferAP) {
          const perStack =
            rune.perStackAdaptiveAP.min +
            (rune.perStackAdaptiveAP.max - rune.perStackAdaptiveAP.min) * levelRatio;
          ap += perStack * stacks;
        } else {
          const perStack =
            rune.perStackAdaptiveAD.min +
            (rune.perStackAdaptiveAD.max - rune.perStackAdaptiveAD.min) * levelRatio;
          bonusAD += perStack * stacks;
        }
      }

      if (rune.perStackAttackSpeedPct) {
        const perStack = champion.isRanged
          ? rune.perStackAttackSpeedPct.ranged
          : rune.perStackAttackSpeedPct.melee;
        bonusASPct += perStack * stacks;
      }

      if (rune.atMaxStacksOmnivamp && runeStacks >= rune.maxStacks) {
        vamp += champion.isRanged
          ? rune.atMaxStacksOmnivamp.ranged
          : rune.atMaxStacksOmnivamp.melee;
      }
    }
  }

  const preferAPMinor = ap > bonusAD;
  if (minorSet.has("eyeball_collector")) {
    if (preferAPMinor) ap += 24;
    else bonusAD += 12;
  }
  if (minorSet.has("zombie_ward")) {
    if (preferAPMinor) ap += 30;
    else bonusAD += 15;
  }
  if (minorSet.has("gathering_storm")) {
    const gsRatio = level / 15;
    if (preferAPMinor) ap += 40 * gsRatio;
    else bonusAD += 20 * gsRatio;
  }
  if (minorSet.has("absolute_focus")) {
    const afRatio = (Math.max(1, Math.min(15, level)) - 1) / 14;
    if (preferAPMinor) ap += 3.3 + (30 - 3.3) * afRatio;
    else bonusAD += 2 + (18 - 2) * afRatio;
  }
  if (minorSet.has("legend_alacrity")) {
    bonusASPct += 21;
  }
  if (minorSet.has("legend_haste")) {
    abilityHaste += 15;
  }
  if (minorSet.has("legend_bloodline")) {
    vamp += 0.08;
  }
  if (minorSet.has("transcendence")) {
    abilityHaste += level >= 6 ? 12 : 6;
  }
  if (minorSet.has("perseverance")) {
    tenacityRemain *= 1 - 0.1;
  }
  if (minorSet.has("revitalize")) {
    healShieldPower += 0.075;
  }

  // Pass 4: Multiplicative Item & Minor Rune Passives + Stacked Passives
  let maxHP = baseHP + bonusHP;
  if (minorSet.has("overgrowth")) {
    maxHP *= 1.03;
  }

  for (const item of unblockedItems) {
    for (const passive of item.passives ?? []) {
      if (passive.type === "bonusHpToAp") {
        ap += bonusHP * passive.pct;
      } else if (passive.type === "bonusHpToAd") {
        bonusAD += bonusHP * passive.pct;
      } else if (passive.type === "bonusAdPctOfBaseAd") {
        bonusAD += baseAD * passive.pct;
      } else if (passive.type === "critDamage") {
        bonusCritMult += passive.bonusMultiplier;
      }
    }
  }

  const passiveMech = champion.passive?.mechanics;
  if (passiveMech?.bonusHpToApRatio) {
    ap += bonusHP * passiveMech.bonusHpToApRatio;
  }
  if (passiveMech?.bonusHpToAdRatio) {
    bonusAD += bonusHP * passiveMech.bonusHpToAdRatio;
  }
  if (passiveMech?.manaToApRatio) {
    ap += maxMana * passiveMech.manaToApRatio;
  }

  let flatMagicReduction = 0;
  let burnApPct = 0;
  const expectedBurnTargets = computeBurnAffinity(champion) >= 0.75 ? 2 : 1;
  for (const item of unblockedItems) {
    for (const passive of item.passives ?? []) {
      if (passive.type === "burnDot") {
        if (passive.apPctPerTarget) {
          burnApPct += passive.apPctPerTarget * expectedBurnTargets;
        }
        if (passive.flatMrReduction) {
          flatMagicReduction += passive.flatMrReduction;
        }
      }
    }
  }
  if (burnApPct > 0) {
    ap *= 1 + burnApPct;
  }

  for (const item of unblockedItems) {
    for (const passive of item.passives ?? []) {
      if (passive.type === "apMultiplier") {
        ap *= 1 + passive.pct;
      } else if (passive.type === "terminusStacks") {
        bonusArmor += passive.armorMrBonus;
        bonusMR += passive.armorMrBonus;
        armPenRemain *= 1 - passive.penPct;
        mrPenRemain *= 1 - passive.penPct;
      } else if (passive.type === "twinguardBonusResists") {
        bonusArmor *= 1 + passive.pct;
        bonusMR *= 1 + passive.pct;
        if (passive.tenacity) {
          tenacityRemain *= 1 - passive.tenacity;
        }
      }
    }
  }

  if (passiveMech?.apToBonusHpRatio) {
    const convertedHp = ap * passiveMech.apToBonusHpRatio;
    bonusHP += convertedHp;
    maxHP += convertedHp;
  }

  let totalArmor = baseArmor + bonusArmor;
  let totalMR = baseMR + bonusMR;
  for (const item of unblockedItems) {
    for (const passive of item.passives ?? []) {
      if (passive.type === "resistMultiplier") {
        totalArmor *= 1 + passive.pct;
        totalMR *= 1 + passive.pct;
        if (passive.bonusTenacity) {
          tenacityRemain *= 1 - passive.bonusTenacity;
        }
      }
    }
  }

  if (minorSet.has("unshakeable")) {
    totalArmor *= 1.09;
    totalMR *= 1.09;
  }

  if (champion.kitPassive) {
    if (champion.kitPassive.baseStackedAttackSpeedPct) {
      bonusASPct += champion.kitPassive.baseStackedAttackSpeedPct;
    }
    if (champion.kitPassive.apToAttackSpeedPer100AP) {
      bonusASPct += (ap / 100) * champion.kitPassive.apToAttackSpeedPer100AP;
    }
  }

  if (champion.passive) {
    if (champion.passive.bonusAttackSpeed) {
      bonusASPct += champion.passive.bonusAttackSpeed * 100;
    }
    if (champion.passive.attackSpeedPerAp) {
      bonusASPct += ap * champion.passive.attackSpeedPerAp * 100;
    }
    const vampByRank = champion.passive.mechanics?.abilityVampByUltRank;
    const passiveVamp = vampByRank
      ? (ultimateRank(level) > 0 ? vampByRank[ultimateRank(level) - 1] ?? 0 : 0)
      : champion.passive.physicalAbilityVamp ?? 0;
    if (passiveVamp) {
      vamp += passiveVamp;
      abilityVamp += passiveVamp;
    }
  }

  if (passiveMech?.doubleCritChance) {
    critChance *= 2;
  }
  // Measured (Ambessa, Practice Tool 2026-12-06: passive 20% + Serylda's 35% acts as 55%, autos 97 and
  // empowered 123): innate penetration ADDS to the item penetration instead of multiplying.
  let innateArmorPen = 0;
  if (passiveMech?.innateArmorPenPct) {
    innateArmorPen += passiveMech.innateArmorPenPct;
  }
  if (passiveMech?.innateArmorPenPctByUltRank) {
    const rank = ultimateRank(level);
    const pen = rank > 0 ? (passiveMech.innateArmorPenPctByUltRank[rank - 1] ?? 0) : 0;
    innateArmorPen += pen;
  }
  const innateMagicPen =
    passiveMech?.innateMagicPenPct ?? champion.passive?.bonusPctMagicPen;
  if (innateMagicPen) {
    mrPenRemain *= 1 - innateMagicPen;
  }

  const clampedCrit = Math.min(1, critChance);
  const attackSpeed = Math.min(
    MAX_ATTACK_SPEED,
    champion.stats.attackSpeed.base +
      champion.stats.attackSpeed.ratio * (bonusASPct / 100)
  );

  const cdrPct = abilityHaste > 0 ? abilityHaste / (100 + abilityHaste) : 0;

  return {
    totalGold,
    maxHP,
    bonusHP,
    maxMana,
    baseAD,
    bonusAD,
    totalAD: baseAD + bonusAD,
    ap,
    armor: totalArmor,
    bonusArmor: totalArmor - baseArmor,
    mr: totalMR,
    bonusMR: totalMR - baseMR,
    attackSpeed,
    abilityHaste,
    cdrPct,
    critChance: clampedCrit,
    critMultiplier:
      (BASE_CRIT_MULTIPLIER + bonusCritMult) *
      (CRIT_DAMAGE_MODIFIERS[champion.id.toLowerCase()] ?? champion.critDamageModifier ?? 1),
    flatArmorPen,
    percentArmorPen: Math.min(1, 1 - armPenRemain + innateArmorPen),
    percentArmorReduction: 1 - armRedRemain,
    flatMagicPen,
    percentMagicPen: 1 - mrPenRemain,
    percentMagicReduction: 1 - mrRedRemain,
    flatMagicReduction,
    tenacity: 1 - tenacityRemain,
    vamp,
    abilityVamp,
    healShieldPower,
    utilityTags: Array.from(utilitySet).sort(),
    warnings,
  };
}
