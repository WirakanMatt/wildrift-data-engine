import { computeSlotWPAAnalysis, evaluateBuild, inferChampionArchetype } from "../calculator";
import type { BuildConfig, Champion, Item, Rune, SlotUpgradeSuggestion, TargetDummy, ThreatProfile, UserBuildAnalysis } from "../types";
import { ANTI_HEAL_ITEM_IDS } from "./explainBuild";
import { generateStarterBuilds } from "./generateStarterBuilds";
import { isPureApItem } from "./hybridComparison";
import { CRIT_SKIRMISHER_IDS, MANA_BURN_ITEM_IDS, PURE_LETHALITY_IDS, isManalessChampion } from "./idSets";
import { isBootItem } from "./itemPredicates";

/**
 * Evaluates a user's custom Build A or Build B against the champion's optimal reference build,
 * flagging passive conflicts, missing boots, early % pen traps, burst survival risks,
 * missing anti-heal, and archetype traps, while surfacing up to 3 WPA-ranked slot swaps.
 */
export function analyzeUserBuild(
  champion: Champion,
  build: BuildConfig,
  items: Item[],
  runes: Rune[],
  targetDummy: TargetDummy,
  threat: ThreatProfile,
  optimalReferenceBuild?: BuildConfig
): UserBuildAnalysis {
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const archetype = inferChampionArchetype(champion);
  const isManaless = isManalessChampion(champion);
  const userEval = evaluateBuild(champion, 15, build, items, runes, targetDummy, threat);

  let referenceConfig = optimalReferenceBuild;
  if (!referenceConfig) {
    const starters = generateStarterBuilds(champion, items, runes, targetDummy, threat);
    referenceConfig = starters[0]?.build;
  }
  const refEval = referenceConfig
    ? evaluateBuild(champion, 15, referenceConfig, items, runes, targetDummy, threat)
    : userEval;

  const userWpa = userEval.wpa?.wpaPoints ?? 0;
  const refWpa = refEval.wpa?.wpaPoints ?? userWpa;
  const wpaVsOptimal = Number((userWpa - refWpa).toFixed(2));

  const strengths: string[] = [];
  const issues: string[] = [];
  let penalty = 0;

  // 1. Unique passive conflicts
  if (userEval.stats.warnings.length > 0) {
    for (const w of userEval.stats.warnings) {
      issues.push(`Passive conflict: ${w}`);
      penalty += 10;
    }
  } else {
    strengths.push("No unique passive conflicts across equipped items.");
  }

  // 2. Missing boots in Slot 6
  const slot6Id = build.itemIds[5];
  const slot6Item = slot6Id ? itemMap.get(slot6Id) : undefined;
  const hasSlot6Boot = Boolean(slot6Item && isBootItem(slot6Item));
  if (!hasSlot6Boot) {
    issues.push(
      build.itemIds.length < 6
        ? `Incomplete build (${build.itemIds.length}/6 slots filled) — missing Tier 3 Boots in Slot 6.`
        : "Slot 6 is missing Tier 3 Boots (loses key mobility, resistances, or penetration)."
    );
    penalty += 10;
  } else {
    strengths.push(`Slot 6 boots equipped (${slot6Item!.name}).`);
  }

  // 3. Early Slot 1-2 % Armor/Magic Pen vs low-resist targets
  for (let slot = 0; slot < Math.min(2, build.itemIds.length); slot++) {
    const id = build.itemIds[slot];
    const it = itemMap.get(id);
    if (!it) continue;
    const hasEarlyArmorPen =
      (it.stats.percentArmorPen ?? 0) >= 0.15 ||
      ["lord_dominiks_regards", "mortal_reminder", "seryldas_grudge", "terminus"].includes(id);
    const hasEarlyMagicPen =
      (it.stats.percentMagicPen ?? 0) >= 0.15 || ["void_staff", "cryptbloom"].includes(id);
    if (hasEarlyArmorPen && targetDummy.armor < 110) {
      issues.push(
        `Early Slot ${slot + 1} % Armor Pen (${it.name}) is inefficient against low-armor targets (${targetDummy.armor} AR < 110).`
      );
      penalty += 8;
    }
    if (hasEarlyMagicPen && targetDummy.mr < 90) {
      issues.push(
        `Early Slot ${slot + 1} % Magic Pen (${it.name}) is inefficient against low-MR targets (${targetDummy.mr} MR < 90).`
      );
      penalty += 8;
    }
  }

  // 4. Burst survivability
  if (!userEval.survivesBurst) {
    issues.push(
      `Does not survive ${threat.incomingBurst} incoming burst (${userEval.hpAfterEnemyBurst.toFixed(0)} HP deficit).`
    );
    penalty += 12;
  } else {
    strengths.push(
      `Survives ${threat.incomingBurst} incoming burst with ${userEval.hpAfterEnemyBurst.toFixed(0)} HP remaining.`
    );
  }

  // 5. Missing anti-heal when heavy healing is active
  const hasAntiHeal = build.itemIds.some((id) => {
    const it = itemMap.get(id);
    return ANTI_HEAL_ITEM_IDS.has(id) || Boolean(it?.utilityTags?.includes("Anti-Heal"));
  });
  if (threat.hasHeavyHealing) {
    if (!hasAntiHeal) {
      issues.push("Enemy Heavy Healing is active, but the build has no Anti-Heal (Grievous Wounds) item.");
      penalty += 9;
    } else {
      strengths.push("Counter-healing (Anti-Heal) is covered for heavy enemy sustain.");
    }
  }

  // 6. Archetype traps
  let critItemCount = 0;
  for (const id of build.itemIds) {
    const it = itemMap.get(id);
    if (!it) continue;
    if ((it.stats.critChance ?? 0) > 0) critItemCount++;

    if (
      isManaless &&
      ((it.stats.mana ?? 0) > 0 || it.uniqueGroups.includes("tear") || MANA_BURN_ITEM_IDS.has(id))
    ) {
      issues.push(`Archetype trap: ${it.name} grants wasted Mana stats on manaless ${champion.name}.`);
      penalty += 9;
    }

    const isApArchetype =
      archetype === "APMage" || archetype === "APBruiser" || archetype === "Enchanter";
    if (isApArchetype && (PURE_LETHALITY_IDS.has(id) || it.category === "Lethality")) {
      issues.push(`Archetype trap: AD Lethality item (${it.name}) has poor synergy on AP ${champion.name}.`);
      penalty += 12;
    }

    const isPureAdArchetype =
      archetype === "ADFighter" || archetype === "ADAssassin" || archetype === "CritMarksman";
    const hasApAbility = champion.abilities.some((a) => (a.scaling.ap ?? 0) > 0);
    if (isPureAdArchetype && !hasApAbility && isPureApItem(it) && (it.stats.ap ?? 0) >= 60) {
      issues.push(`Archetype trap: Pure AP item (${it.name}) is wasted on AD-scaling ${champion.name}.`);
      penalty += 12;
    }
  }

  if (CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase()) && critItemCount > 2) {
    issues.push(
      `Over-capped Crit trap: ${critItemCount} crit items on Double-Crit ${champion.name} wastes crit chance past 100%.`
    );
    penalty += 10;
  }

  // WPA comparison strength/issue
  if (wpaVsOptimal >= -1.0) {
    strengths.push(
      `Near-optimal WPA (${userWpa >= 0 ? "+" : ""}${userWpa.toFixed(1)} pp, ${wpaVsOptimal >= 0 ? "+" : ""}${wpaVsOptimal.toFixed(1)} pp vs. Standard Ranked).`
    );
  } else if (wpaVsOptimal < -4.0) {
    issues.push(
      `Trails Standard Ranked optimal build by ${Math.abs(wpaVsOptimal).toFixed(1)} pp WPA.`
    );
  }

  // Compute up to 3 weakest/non-optimal slot upgrades via computeSlotWPAAnalysis
  const upgradeCandidates: SlotUpgradeSuggestion[] = [];
  for (let slot = 0; slot < 6; slot++) {
    const currentId = build.itemIds[slot] ?? "";
    const currentItem = currentId ? itemMap.get(currentId) : undefined;
    const breakdown = computeSlotWPAAnalysis(
      champion,
      build,
      slot,
      items,
      runes,
      targetDummy,
      threat
    );
    const best = breakdown.candidates[0];
    if (!best) continue;
    const wpaGain = Number((best.marginalWpa - breakdown.selectedMarginalWpa).toFixed(2));
    if (best.itemId !== currentId && wpaGain > 0.15) {
      const deltaParts: string[] = [];
      if (Math.abs(best.burstDelta) >= 25) {
        deltaParts.push(`${best.burstDelta >= 0 ? "+" : ""}${best.burstDelta.toFixed(0)} Burst`);
      }
      if (Math.abs(best.dpsDelta) >= 15) {
        deltaParts.push(`${best.dpsDelta >= 0 ? "+" : ""}${best.dpsDelta.toFixed(0)} DPS`);
      }
      if (Math.abs(best.ehpDelta) >= 50) {
        deltaParts.push(`${best.ehpDelta >= 0 ? "+" : ""}${best.ehpDelta.toFixed(0)} EHP`);
      }
      const reason =
        deltaParts.length > 0
          ? `+${wpaGain.toFixed(1)} pp WPA (${deltaParts.join(", ")})`
          : `+${wpaGain.toFixed(1)} pp WPA (${best.verdictTag})`;

      upgradeCandidates.push({
        slotIndex: slot,
        currentItemId: currentId,
        currentItemName: currentItem?.name ?? (currentId || "(Empty Slot)"),
        recommendedItemId: best.itemId,
        recommendedItemName: best.itemName,
        wpaGain,
        slotWinProb: Number(best.slotWinProb.toFixed(1)),
        reason,
      });
    }
  }

  const slotUpgrades = upgradeCandidates
    .sort((a, b) => b.wpaGain - a.wpaGain)
    .slice(0, 3);

  const wpaGapPenalty = wpaVsOptimal < 0 ? Math.min(35, Math.abs(wpaVsOptimal) * 2.4) : 0;
  const rawScore = 96 - penalty - wpaGapPenalty + (userEval.survivesBurst ? 2 : 0);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  let grade: "S" | "A" | "B" | "C" = "C";
  if (score >= 88 && userEval.stats.warnings.length === 0 && (userEval.survivesBurst || !refEval.survivesBurst)) {
    grade = "S";
  } else if (score >= 74) {
    grade = "A";
  } else if (score >= 56) {
    grade = "B";
  }

  return {
    grade,
    score,
    wpaPoints: Number(userWpa.toFixed(2)),
    wpaVsOptimal,
    strengths,
    issues,
    slotUpgrades,
  };
}
