import { type CounterTriangleContext, analyzeChampionKit } from "../calculator";
import type { Champion, ChampionArchetype, ChampionKitAnalysis, EvaluationResult, Item, ThreatProfile } from "../types";
import { AD_ARTILLERY_SIGNATURE_IDS, AD_ARTILLERY_SURVIVE_IDS, AD_ARTILLERY_UNLOCKED_ITEM_IDS, AD_COMBO_DIVER_CORE_IDS, AD_COMBO_DIVER_SLOT1_IDS, AP_ASSASSIN_LICH_BANE_IDS, AP_ASSASSIN_PRIORITY_IDS, AP_ASSASSIN_RIFTMAKER_IDS, BRUISER_SLOT_1_2_CORE_IDS, BURN_DOT_PRIORITY_CHAMPION_IDS, BURST_MAGE_PRIORITY_IDS, CRIT_SKIRMISHER_IDS, DIVER_PRIORITY_IDS, DOUBLE_CRIT_PRIORITY_IDS, GALIO_MR_AP_TANK_PRIORITY_IDS, GALIO_PURE_ARMOR_PENALTY_IDS, GRIEVOUS_WOUNDS_IDS, IMMOLATE_TANK_IDS, JUGGERNAUT_PRIORITY_IDS, KAYN_RHAAST_CORE_IDS, KAYN_SHADOW_CORE_IDS, MARKSMAN_AUTO_BRUISER_PENALTY_IDS, MARKSMAN_AUTO_PRIORITY_IDS, ONHIT_SKIRMISHER_PRIORITY_IDS, ON_HIT_MARKSMAN_CORE_IDS, ON_HIT_MARKSMAN_IDS, PURE_CRIT_ANCHOR_PRIORITY_IDS, PURE_CRIT_BORK_ALLOWED_IDS, RESIST_HASTE_TANK_PRIORITY_IDS, SHEEN_CORE_IDS, SMOLDER_FORBIDDEN_ITEM_IDS, SPELL_WEAVING_CRIT_PRIORITY_IDS, SYLAS_PRIORITY_IDS, WAVE1_DRAIN_BRUISER_IDS, WAVE1_HYBRID_DIVER_IDS, WAVE1_SURVIVABILITY_IDS, WAVE2_AD_ASSASSIN_CORE_IDS, WAVE2_DOUBLE_CRIT_SURVIVAL_IDS, WAVE2_SUSTAINED_AP_IDS, WAVE3_CRIT_CORE_IDS, WAVE3_ON_HIT_CORE_IDS, WAVE4_BATTLEMAGE_CORE_IDS, WAVE4_BATTLEMAGE_IDS, WAVE4_BURN_CORE_IDS, WAVE4_BURN_ZONE_IDS, WAVE4_BURST_CORE_IDS, WAVE4_BURST_MAGE_IDS, WAVE5_SUPPORT_CORE_IDS, WAVE5_TANK_CORE_IDS, WAVE5_TANK_SUPPORT_IDS, WAVE6_ENCHANTER_CORE_IDS, ZERO_RESIST_PURE_HP_IDS, hasBonusResistAbilityScaling, isAdArtilleryCaster, isAdComboCasterDiver, isApBurstAssassin, isBruiserSkirmisherOrWarden, isDoubleCritChampion, isManalessChampion, isResistScalingWarden, isSnowballBootMode, isSpellWeavingCritCaster } from "./idSets";
import type { StrategyFocus } from "./strategyTypes";

function computeWpaScoreAdjustment(
  ev: EvaluationResult,
  focus: StrategyFocus,
  slotMarginalWpa = 0,
  evalThreat?: ThreatProfile
): number {
  const wpaPoints = ev.wpa?.wpaPoints ?? 0;
  const verdict = ev.wpa?.verdictTag;
  const highThreat = (evalThreat?.incomingBurst ?? 0) >= 3500;

  if (focus === "Burst") {
    return wpaPoints * 14 + slotMarginalWpa * 18;
  }
  if (focus === "SustainedDPS") {
    return wpaPoints * 24 + slotMarginalWpa * 30;
  }
  if (focus === "Survivability") {
    let bonus = wpaPoints * 40 + slotMarginalWpa * 50;
    if (verdict === "High-WPA Counter") bonus += 160;
    if (verdict === "Win-More / Greed") bonus -= 220;
    return bonus;
  }
  let bonus = wpaPoints * 32 + slotMarginalWpa * 42;
  if (verdict === "Core Spike") bonus += 90;
  if (verdict === "High-WPA Counter") bonus += highThreat ? 140 : 80;
  if (verdict === "Win-More / Greed" && highThreat) bonus -= 160;
  return bonus;
}

export function scoreEvaluation(
  ev: EvaluationResult,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  slot: number,
  counterCtx?: CounterTriangleContext,
  champion?: Champion,
  candItem?: Item,
  evalThreat?: ThreatProfile,
  chosenItems: Item[] = [],
  kitAnalysis?: ChampionKitAnalysis,
  slotMarginalWpa = 0
): number {
  const coreScore = scoreEvaluationCore(
    ev,
    archetype,
    focus,
    slot,
    counterCtx,
    champion,
    candItem,
    evalThreat,
    chosenItems,
    kitAnalysis
  );
  return coreScore + computeWpaScoreAdjustment(ev, focus, slotMarginalWpa, evalThreat);
}

function scoreEvaluationCore(
  ev: EvaluationResult,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  slot: number,
  counterCtx?: CounterTriangleContext,
  champion?: Champion,
  candItem?: Item,
  evalThreat?: ThreatProfile,
  chosenItems: Item[] = [],
  kitAnalysis?: ChampionKitAnalysis
): number {
  const cid = champion?.id.toLowerCase() ?? "";
  const kit = kitAnalysis ?? (champion ? analyzeChampionKit(champion) : undefined);
  const isKsante = cid === "ksante" || cid === "k_sante";
  const isResistWarden = Boolean(
    champion && kit && isResistScalingWarden(champion, kit)
  );
  const isResistScalingTank = Boolean(
    isResistWarden ||
      (champion && hasBonusResistAbilityScaling(champion))
  );
  let resistTankAdjustment = 0;
  if (isResistScalingTank) {
    const totalBonusResists =
      (ev.stats.bonusArmor ?? 0) + (ev.stats.bonusMR ?? 0);
    if (focus !== "Burst") {
      resistTankAdjustment +=
        totalBonusResists * (isKsante || isResistWarden ? 4.5 : 2.5);
    }
    if (candItem && ZERO_RESIST_PURE_HP_IDS.has(candItem.id)) {
      resistTankAdjustment -= isKsante || isResistWarden ? 4500 : 550;
    } else if (candItem && RESIST_HASTE_TANK_PRIORITY_IDS.has(candItem.id)) {
      if (candItem.id !== "thornmail" || evalThreat?.hasHeavyHealing) {
        resistTankAdjustment += isKsante || isResistWarden ? 420 : 200;
      }
    }
  }

  const isAdArtillery = Boolean(
    champion && kit && isAdArtilleryCaster(champion, kit)
  );
  let kitAdjustment = 0;
  if (kit && candItem) {
    if (champion && isSpellWeavingCritCaster(champion, kit)) {
      if (SPELL_WEAVING_CRIT_PRIORITY_IDS.has(candItem.id)) {
        if (
          slot === 0 &&
          (candItem.id === "trinity_force" || candItem.id === "essence_reaver")
        ) {
          kitAdjustment += 720;
          if (cid === "jhin") {
            kitAdjustment += candItem.id === "essence_reaver" ? 200 : -300;
          }
        } else {
          kitAdjustment += 520;
          if (cid === "smolder" && candItem.id === "spear_of_shojin") {
            kitAdjustment += 220;
          }
        }
      } else if (
        !kit.needsAttackSpeed &&
        (((candItem.stats.attackSpeedPct ?? 0) >= 25 &&
          !SHEEN_CORE_IDS.has(candItem.id) &&
          candItem.id !== "trinity_force") ||
          SMOLDER_FORBIDDEN_ITEM_IDS.has(candItem.id))
      ) {
        kitAdjustment -= 650;
      }
    } else if (isAdArtillery) {
      if (focus === "Survivability") {
        if (AD_ARTILLERY_SURVIVE_IDS.has(candItem.id)) {
          kitAdjustment += 350;
        }
      } else {
        if (AD_ARTILLERY_UNLOCKED_ITEM_IDS.has(candItem.id)) {
          kitAdjustment += 260;
        }
        if (AD_ARTILLERY_SIGNATURE_IDS.has(candItem.id)) {
          kitAdjustment += 180;
        }
        if (candItem.id === "black_cleaver") {
          kitAdjustment -= 350;
        }
      }
      if (
        (candItem.stats.attackSpeedPct ?? 0) >= 25 &&
        (candItem.stats.critChance ?? 0) === 0
      ) {
        kitAdjustment -= 600;
      }
    } else if (
      (champion && isAdComboCasterDiver(champion, archetype, kit)) ||
      (kit.sheenAffinity < 0.3 &&
        !kit.needsAttackSpeed &&
        (archetype === "ADFighter" ||
          champion?.subclass === "Diver" ||
          champion?.subclass === "Skirmisher"))
    ) {
      if (AD_COMBO_DIVER_CORE_IDS.has(candItem.id)) {
        kitAdjustment +=
          slot === 0 && AD_COMBO_DIVER_SLOT1_IDS.has(candItem.id) ? 680 : 520;
      }
      if (
        candItem.id === "trinity_force" ||
        candItem.id === "dusk_and_dawn" ||
        (!isSnowballBootMode(focus) && candItem.id === "divine_sunderer")
      ) {
        kitAdjustment -= 2500;
      } else if ((candItem.stats.attackSpeedPct ?? 0) >= 20) {
        kitAdjustment -= 650;
      }
    } else if (champion && isDoubleCritChampion(champion)) {
      if (DOUBLE_CRIT_PRIORITY_IDS.has(candItem.id)) {
        kitAdjustment += 520;
      } else if (
        focus !== "Survivability" &&
        (candItem.id === "youmuus_ghostblade" ||
          candItem.id === "duskblade_of_draktharr" ||
          candItem.id === "serpents_fang" ||
          candItem.id === "edge_of_night" ||
          candItem.id === "hubris" ||
          candItem.id === "divine_sunderer")
      ) {
        kitAdjustment -= 350;
      }
    } else if (archetype === "CritMarksman" && ON_HIT_MARKSMAN_IDS.has(cid)) {
      if (focus !== "Survivability") {
        if (ON_HIT_MARKSMAN_CORE_IDS.has(candItem.id)) {
          kitAdjustment += 420;
        } else if (MARKSMAN_AUTO_PRIORITY_IDS.has(candItem.id)) {
          kitAdjustment += 260;
        } else if (MARKSMAN_AUTO_BRUISER_PENALTY_IDS.has(candItem.id)) {
          kitAdjustment -= 900;
        }
      }
    } else if (archetype === "CritMarksman") {
      if (focus !== "Survivability") {
        if (
          candItem.id === "blade_of_the_ruined_king" &&
          !PURE_CRIT_BORK_ALLOWED_IDS.has(cid)
        ) {
          kitAdjustment -= 1500;
        } else if (PURE_CRIT_ANCHOR_PRIORITY_IDS.has(candItem.id)) {
          kitAdjustment += 520;
          if (candItem.id === "infinity_edge" && slot >= 1) {
            kitAdjustment += 350;
          } else if (
            slot === 0 &&
            (candItem.id === "bloodthirster" ||
              candItem.id === "stormrazor" ||
              candItem.id === "the_collector" ||
              candItem.id === "yun_tal_wildarrows" ||
              candItem.id === "essence_reaver")
          ) {
            kitAdjustment += 320;
          }
        } else if ((candItem.stats.critChance ?? 0) > 0) {
          kitAdjustment += 320;
        } else if (MARKSMAN_AUTO_BRUISER_PENALTY_IDS.has(candItem.id)) {
          kitAdjustment -= 1200;
        }
      }
    } else if (archetype === "APMage" && kit.onHitAffinity < 0.45) {
      if (focus !== "Survivability") {
        if (isApBurstAssassin(champion, kit)) {
          if (AP_ASSASSIN_PRIORITY_IDS.has(candItem.id)) {
            kitAdjustment += 480;
            if (candItem.id === "infinity_orb") {
              // Flat magic penetration plus the low-health crit execute is the
              // defining second-item burst breakpoint for melee AP assassins.
              kitAdjustment += slot === 1 ? 900 : 420;
            }
          } else if (
            AP_ASSASSIN_LICH_BANE_IDS.has(cid) &&
            candItem.id === "lich_bane"
          ) {
            kitAdjustment += slot === 0 ? 540 : 480;
          } else if (
            AP_ASSASSIN_RIFTMAKER_IDS.has(cid) &&
            candItem.id === "riftmaker"
          ) {
            kitAdjustment += slot === 0 ? 540 : 480;
          } else if (candItem.id === "spellslingers_shoes") {
            kitAdjustment += 380;
          } else if (candItem.id === "cryptbloom") {
            kitAdjustment += 80;
          } else if (candItem.id === "bloodletters_curse") {
            kitAdjustment -= 500;
          }
        } else {
          if (BURST_MAGE_PRIORITY_IDS.has(candItem.id)) {
            kitAdjustment += slot === 0 ? 420 : 380;
          }
          if (kit.burnAffinity < 0.7) {
            if (candItem.id === "void_staff") {
              kitAdjustment += 140;
            } else if (candItem.id === "cryptbloom") {
              kitAdjustment += 260;
            } else if (candItem.id === "bloodletters_curse") {
              kitAdjustment -= 500;
            }
          }
        }
      }
    }
    if (cid === "galio" && (evalThreat?.magicShare ?? 0.5) >= 0.2) {
      if (GALIO_MR_AP_TANK_PRIORITY_IDS.has(candItem.id)) {
        kitAdjustment += slot <= 1 ? 750 : 520;
      } else if (GALIO_PURE_ARMOR_PENALTY_IDS.has(candItem.id)) {
        kitAdjustment -= 750;
      }
    }
    if (cid === "sylas") {
      if (candItem.id === "lich_bane") {
        kitAdjustment += slot === 0 ? 900 : slot === 1 ? 650 : 420;
      } else if (
        (candItem.id === "dusk_and_dawn" || candItem.id === "riftmaker") &&
        slot <= 1
      ) {
        kitAdjustment += 450;
      } else if (SYLAS_PRIORITY_IDS.has(candItem.id)) {
        kitAdjustment += 380;
      }
    }
  }

  let assassinLethalityBonus = 0;
  if (
    archetype === "ADAssassin" &&
    candItem &&
    (focus === "Standard" || focus === "Burst") &&
    (candItem.category === "Lethality" || (candItem.stats.flatArmorPen ?? 0) > 0)
  ) {
    assassinLethalityBonus = 280;
  }

  if (champion && candItem) {
    if (cid === "kayn_rhaast") {
      if (KAYN_RHAAST_CORE_IDS.has(candItem.id)) {
        kitAdjustment += slot <= 1 ? 620 : 360;
      }
    } else if (cid === "kayn_shadow") {
      if (KAYN_SHADOW_CORE_IDS.has(candItem.id)) {
        kitAdjustment += slot <= 1 ? 620 : 360;
      }
    } else if (archetype === "ADAssassin" && WAVE2_AD_ASSASSIN_CORE_IDS.has(candItem.id)) {
      kitAdjustment += slot <= 1 ? 540 : 300;
    }

    if (CRIT_SKIRMISHER_IDS.has(cid)) {
      if (WAVE2_DOUBLE_CRIT_SURVIVAL_IDS.has(candItem.id) && slot >= 2) {
        kitAdjustment += 360;
      }
      if (candItem.id === "infinity_edge" && slot === 0) kitAdjustment += 900;
      if (candItem.id === "immortal_shieldbow" || candItem.id === "bloodthirster") {
        kitAdjustment += slot === 1 ? 700 : 260;
      }
    }

    if (WAVE2_SUSTAINED_AP_IDS.has(cid)) {
      if (candItem.id === "riftmaker" || candItem.id === "void_staff") {
        kitAdjustment += slot <= 1 ? 560 : 300;
      }
      if (candItem.id === "lich_bane" || candItem.id === "infinity_orb") {
        kitAdjustment += 360;
      }
    }

    if (archetype === "CritMarksman") {
      if (ON_HIT_MARKSMAN_IDS.has(cid) && WAVE3_ON_HIT_CORE_IDS.has(candItem.id)) {
        kitAdjustment += slot <= 1 ? 500 : 280;
      } else if (!ON_HIT_MARKSMAN_IDS.has(cid) && WAVE3_CRIT_CORE_IDS.has(candItem.id)) {
        kitAdjustment += slot <= 2 ? 430 : 220;
      }
    }

    if (WAVE4_BURN_ZONE_IDS.has(cid) && WAVE4_BURN_CORE_IDS.has(candItem.id)) {
      kitAdjustment += slot <= 2 ? 540 : 280;
    }
    if (WAVE4_BATTLEMAGE_IDS.has(cid) && WAVE4_BATTLEMAGE_CORE_IDS.has(candItem.id)) {
      kitAdjustment += slot <= 2 ? 480 : 260;
    }
    if (WAVE4_BURST_MAGE_IDS.has(cid) && WAVE4_BURST_CORE_IDS.has(candItem.id)) {
      kitAdjustment += slot <= 2 ? 500 : 260;
    }
    if (archetype === "VanguardTank") {
      const tankPriority = WAVE5_TANK_SUPPORT_IDS.has(cid)
        ? WAVE5_SUPPORT_CORE_IDS
        : WAVE5_TANK_CORE_IDS;
      if (tankPriority.has(candItem.id)) kitAdjustment += slot <= 2 ? 460 : 240;
    }
    if (archetype === "Enchanter" && WAVE6_ENCHANTER_CORE_IDS.has(candItem.id)) {
      kitAdjustment += slot <= 2 ? 420 : 220;
    }
  }

  let antiHealBonus = 0;
  if (candItem && focus !== "Burst") {
    const alreadyHasAntiHeal = chosenItems.some(
      (it) =>
        GRIEVOUS_WOUNDS_IDS.has(it.id) ||
        (it.utilityTags ?? []).includes("Anti-Heal")
    );
    if (
      candItem.id === "lord_dominiks_regards" &&
      evalThreat?.hasHeavyHealing &&
      !alreadyHasAntiHeal &&
      (archetype === "CritMarksman" || archetype === "ADAssassin")
    ) {
      antiHealBonus = -2500;
    } else if (GRIEVOUS_WOUNDS_IDS.has(candItem.id)) {
      if (evalThreat?.hasHeavyHealing) {
        if (!alreadyHasAntiHeal) {
          if (candItem.id === "thornmail") {
            antiHealBonus =
              archetype === "VanguardTank"
                ? 1200
                : archetype === "ADFighter" || archetype === "APBruiser"
                ? 1050
                : 300;
          } else if (candItem.id === "mortal_reminder") {
            antiHealBonus =
              archetype === "CritMarksman" || archetype === "ADAssassin"
                ? 2600
                : archetype === "ADFighter"
                ? 650
                : 0;
          } else if (candItem.id === "morellonomicon") {
            antiHealBonus =
              archetype === "APMage" || archetype === "APBruiser"
                ? 1400
                : archetype === "Enchanter"
                ? 950
                : 0;
          } else if (candItem.id === "chempunk_chainsword") {
            antiHealBonus =
              archetype === "ADFighter"
                ? 1050
                : archetype === "ADAssassin"
                ? 600
                : 0;
          }
        }
      } else {
        antiHealBonus = -80;
      }
    }
  }

  const burnAffinity = kit?.burnAffinity ?? 0;
  const isBattlemage = champion?.subclass === "Battlemage";
  const dotWeight =
    burnAffinity >= 0.75
      ? focus === "SustainedDPS"
        ? 9.0
        : focus === "Burst"
        ? 2.5
        : focus === "Survivability"
        ? 3.5
        : 7.5
      : archetype === "VanguardTank" ||
        archetype === "APBruiser" ||
        isBattlemage
      ? focus === "SustainedDPS"
        ? 5.5
        : focus === "Burst"
        ? 1.5
        : focus === "Survivability"
        ? 2.5
        : 4.0
      : focus === "SustainedDPS"
      ? 3.5
      : 1.5;
  const dotDpsScore = ev.dotDps * dotWeight;

  let dotAuraSynergyBonus = 0;
  if (candItem) {
    const magicShare = evalThreat?.magicShare ?? 0.5;
    const champIsManaless = champion ? isManalessChampion(champion) : false;
    if (BURN_DOT_PRIORITY_CHAMPION_IDS.has(cid)) {
      if (candItem.id === "liandrys_torment") {
        if (cid === "amumu") {
          dotAuraSynergyBonus +=
            focus === "Survivability" ? -100 : slot <= 3 ? 3100 : 1800;
        } else {
          dotAuraSynergyBonus += slot <= 1 ? 680 : 360;
        }
      } else if (candItem.id === "blackfire_torch" && !champIsManaless) {
        dotAuraSynergyBonus += slot <= 1 ? 720 : 380;
      } else if (candItem.id === "malignance" && !champIsManaless) {
        dotAuraSynergyBonus += slot >= 1 ? 260 : 120;
      } else if (
        candItem.id === "riftmaker" &&
        (cid === "mordekaiser" ||
          cid === "rumble" ||
          cid === "swain" ||
          cid === "singed" ||
          cid === "lillia")
      ) {
        dotAuraSynergyBonus += slot <= 1 ? 620 : 340;
      }
    } else if (burnAffinity >= 0.75) {
      if (candItem.id === "liandrys_torment") {
        dotAuraSynergyBonus += slot <= 1 ? 450 : 240;
      } else if (candItem.id === "blackfire_torch" && !champIsManaless) {
        dotAuraSynergyBonus += slot <= 1 ? 450 : 240;
      }
    }

    if (IMMOLATE_TANK_IDS.has(cid)) {
      if (candItem.id === "hollow_radiance") {
        dotAuraSynergyBonus +=
          magicShare >= 0.5 ? (slot <= 1 ? 2100 : 1320) : -150;
      } else if (candItem.id === "sunfire_aegis") {
        dotAuraSynergyBonus +=
          magicShare < 0.5 ? (slot <= 1 ? 2100 : 1320) : -150;
      } else if (candItem.id === "unending_despair") {
        dotAuraSynergyBonus += cid === "amumu" ? (slot >= 1 ? 1650 : 600) : 260;
      }
    } else if (
      archetype === "VanguardTank" &&
      candItem.id === "unending_despair" &&
      focus !== "Burst"
    ) {
      dotAuraSynergyBonus += 180;
    }
  }

  if (focus === "Burst") {
    return (
      ev.comboBurst * 3.5 +
      ev.autoDps * 0.25 +
      ev.weightedEHP * 0.015 +
      dotDpsScore +
      dotAuraSynergyBonus +
      resistTankAdjustment +
      kitAdjustment +
      assassinLethalityBonus
    );
  }

  const tags = new Set(ev.stats.utilityTags);
  const survBonus = ev.survivesBurst ? 350 : 0;
  const ehpMult = counterCtx?.ehpWeightMultiplier ?? 1;
  const tenMult = counterCtx?.tenacityWeightMultiplier ?? 1;
  const burstMult = counterCtx?.burstWeightMultiplier ?? 1;
  const dpsMult = counterCtx?.sustainedDpsWeightMultiplier ?? 1;
  const peelMult = counterCtx?.peelWeightMultiplier ?? 1;
  const hsMult = counterCtx?.healShieldWeightMultiplier ?? 1;
  const hasPenOrShred =
    ev.stats.percentArmorPen > 0 ||
    ev.stats.percentArmorReduction > 0 ||
    ev.stats.percentMagicPen > 0 ||
    ev.stats.percentMagicReduction > 0 ||
    ev.stats.flatArmorPen > 0 ||
    ev.stats.flatMagicPen > 0;
  const penTriangleBonus =
    (counterCtx?.penShredBonusWeight ?? 0) > 0 && (hasPenOrShred || tags.has("Anti-Shield"))
      ? counterCtx!.penShredBonusWeight
      : 0;

  const sustainedAbilityDps = ev.abilityBreakdown.reduce(
    (sum, ab) => sum + ab.damage / Math.max(1.5, ab.cooldown),
    0
  );
  const sixSecSustained =
    ev.autoDps * 6 +
    sustainedAbilityDps * 6 +
    ev.onHitPerAuto * ev.stats.attackSpeed * 1.2;
  const pctPenTotal =
    ev.stats.percentArmorPen +
    ev.stats.percentArmorReduction +
    ev.stats.percentMagicPen +
    ev.stats.percentMagicReduction;

  let subclassItemBonus = 0;
  if (
    candItem &&
    champion &&
    (WAVE1_DRAIN_BRUISER_IDS.has(cid) || WAVE1_HYBRID_DIVER_IDS.has(cid)) &&
    WAVE1_SURVIVABILITY_IDS.has(candItem.id)
  ) {
    subclassItemBonus += slot <= 2 ? 360 : 140;
  }
  if (candItem && champion?.subclass === "Juggernaut" && JUGGERNAUT_PRIORITY_IDS.has(candItem.id)) {
    subclassItemBonus = 95;
  } else if (candItem && champion?.subclass === "Diver") {
    if (DIVER_PRIORITY_IDS.has(candItem.id)) {
      if (
        kit &&
        kit.sheenAffinity < 0.3 &&
        (candItem.id === "trinity_force" || candItem.id === "dusk_and_dawn")
      ) {
        subclassItemBonus = -1200;
      } else {
        subclassItemBonus = 450;
      }
    } else if (
      focus !== "SustainedDPS" &&
      (candItem.stats.attackSpeedPct ?? 0) >= 25 &&
      !SHEEN_CORE_IDS.has(candItem.id)
    ) {
      subclassItemBonus = -450;
    }
  } else if (
    candItem &&
    champion?.subclass === "Skirmisher" &&
    !CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase()) &&
    ONHIT_SKIRMISHER_PRIORITY_IDS.has(candItem.id)
  ) {
    subclassItemBonus = 95;
  }

  let bruiserSlotCoreBonus = 0;
  if (
    candItem &&
    slot <= 1 &&
    champion &&
    isBruiserSkirmisherOrWarden(champion)
  ) {
    const skipSheenBonus = kit && kit.sheenAffinity < 0.3;
    if (
      BRUISER_SLOT_1_2_CORE_IDS.has(candItem.id) &&
      !(skipSheenBonus && SHEEN_CORE_IDS.has(candItem.id))
    ) {
      bruiserSlotCoreBonus += slot === 0 ? 300 : 160;
    }
    if (!skipSheenBonus && SHEEN_CORE_IDS.has(candItem.id)) {
      bruiserSlotCoreBonus += slot === 0 ? 260 : 140;
    }
  }

  if (archetype === "Enchanter") {
    if (focus === "SustainedDPS") {
      return (
        ev.autoDps * 2.2 +
        sustainedAbilityDps * 1.6 +
        dotDpsScore * 0.25 +
        ev.peelScore * 10 * peelMult +
        ev.healShieldPerSec * 10 * hsMult +
        ev.teamImpactScore * 8 +
        (tags.has("Team Damage Amp") ? 180 : 0) +
        (tags.has("Anti-Heal") ? 140 : 0) +
        (tags.has("Ally Buff") ? 140 : 0) +
        (tags.has("Peel / CC") || tags.has("Slow / Peel") ? 120 : 0) +
        subclassItemBonus +
        antiHealBonus
      );
    }
    let base =
      ev.healShieldPerSec * 14 * hsMult +
      ev.teamImpactScore * 8 +
      ev.peelScore * 4 * peelMult +
      ev.stats.abilityHaste * 6 +
      ev.stats.maxHP * 0.12 * ehpMult +
      ev.comboBurst * 0.15;
    if (focus === "Survivability") {
      base +=
        ev.weightedEHP * 0.45 * ehpMult +
        ev.healShieldPerSec * 4 * hsMult +
        (ev.survivesBurst ? 600 : survBonus) +
        Math.max(-1500, ev.hpAfterEnemyBurst) * 0.2;
    }
    return base + subclassItemBonus + antiHealBonus;
  }

  if (archetype === "VanguardTank") {
    const ehpShift = Math.max(0, ehpMult - 1);
    if (focus === "SustainedDPS") {
      return (
        sixSecSustained * 0.55 +
        ev.autoDps * 2.0 +
        dotDpsScore +
        dotAuraSynergyBonus +
        ev.peelScore * 10 * peelMult +
        ev.teamImpactScore * 8 +
        ev.weightedEHP * 0.2 +
        (tags.has("Peel / AS Slow") ? 180 : 0) +
        (tags.has("Team Damage Amp") ? 160 : 0) +
        (tags.has("Anti-Heal") ? 140 : 0) +
        subclassItemBonus +
        bruiserSlotCoreBonus +
        resistTankAdjustment +
        kitAdjustment +
        antiHealBonus
      );
    }
    let base =
      ev.weightedEHP * 0.45 * ehpMult +
      ev.teamImpactScore * 14 +
      ev.peelScore * 12 * peelMult +
      ev.stats.abilityHaste * 8 +
      ev.stats.tenacity * 400 * tenMult +
      (ehpShift > 0 && ev.survivesBurst ? 450 * ehpShift : 0) +
      ev.comboBurst * 0.25 +
      dotDpsScore +
      dotAuraSynergyBonus;
    if (focus === "Survivability") {
      base +=
        ev.weightedEHP * 0.75 * ehpMult +
        Math.max(-1500, ev.hpAfterEnemyBurst) * 0.3 +
        ev.selfShield * 1.1 +
        ev.stats.vamp * 1500 +
        ev.stats.tenacity * 450 * tenMult +
        (ev.survivesBurst ? 750 : 0);
    }
    return base + subclassItemBonus + bruiserSlotCoreBonus + resistTankAdjustment + kitAdjustment + antiHealBonus;
  }

  if ((archetype === "ADFighter" || archetype === "APBruiser") && !isAdArtillery) {
    if (focus === "SustainedDPS") {
      return (
        sixSecSustained * 0.65 +
        ev.autoDps * 2.0 +
        dotDpsScore +
        dotAuraSynergyBonus +
        ev.onHitPerAuto * 2.2 +
        pctPenTotal * 650 +
        ev.stats.abilityHaste * 10 +
        ev.comboBurst * 0.3 +
        Math.pow(Math.max(1000, ev.weightedEHP) / 2200, 0.2) * 120 +
        subclassItemBonus +
        bruiserSlotCoreBonus +
        resistTankAdjustment +
        kitAdjustment +
        antiHealBonus
      );
    }
    const offense = ev.comboBurst * burstMult + ev.autoDps * 2.2 * dpsMult;
    const ehpShift = Math.max(0, ehpMult - 1);
    const tenShift = Math.max(0, tenMult - 1);
    const ehpExponent = 0.55 + ehpShift * 0.55;
    const bruiserCore =
      offense * Math.pow(ev.weightedEHP / 2200, ehpExponent) +
      dotDpsScore +
      dotAuraSynergyBonus +
      ev.weightedEHP * 0.5 * ehpShift +
      ev.stats.abilityHaste * 14 +
      ev.stats.tenacity * (250 + 950 * tenShift) * tenShift +
      (ehpShift > 0 && ev.survivesBurst ? 600 * ehpShift : 0) +
      ev.teamImpactScore * 5 +
      penTriangleBonus +
      subclassItemBonus +
      bruiserSlotCoreBonus +
      resistTankAdjustment +
      kitAdjustment +
      antiHealBonus;
    if (focus === "Survivability") {
      return (
        ev.weightedEHP * 0.95 * ehpMult +
        (ev.survivesBurst ? 850 : 0) +
        Math.max(-1500, ev.hpAfterEnemyBurst) * 0.3 +
        ev.stats.vamp * 2200 +
        ev.selfShield * 1.1 +
        ev.stats.healShieldPower * 700 +
        ev.stats.tenacity * 450 * tenMult +
        (tags.has("Sustain") ? 120 : 0) +
        (tags.has("Self-Shield") ? 120 : 0) +
        (tags.has("Anti-Burst / Stasis") ? 120 : 0) +
        bruiserCore * 0.45 +
        (resistTankAdjustment + kitAdjustment + antiHealBonus) * 0.55
      );
    }
    return bruiserCore;
  }

  // ADAssassin, CritMarksman, APMage
  if (focus === "SustainedDPS") {
    return (
      sixSecSustained * 0.7 +
      ev.autoDps * 2.2 +
      dotDpsScore +
      dotAuraSynergyBonus +
      ev.onHitPerAuto * 2.2 +
      pctPenTotal * 650 +
      ev.stats.abilityHaste * 8 +
      ev.comboBurst * 0.25 +
      subclassItemBonus +
      bruiserSlotCoreBonus +
      kitAdjustment +
      antiHealBonus
    );
  }
  if (focus === "Survivability") {
    return (
      ev.weightedEHP * 0.95 * ehpMult +
      (ev.survivesBurst ? 850 : 0) +
      Math.max(-1500, ev.hpAfterEnemyBurst) * 0.3 +
      ev.stats.vamp * 2000 +
      ev.selfShield * 1.1 +
      (ev.comboBurst * burstMult + ev.autoDps * 1.6 * dpsMult) *
        Math.pow((ev.weightedEHP * ehpMult) / 2200, 0.7) +
      dotDpsScore +
      dotAuraSynergyBonus +
      ev.stats.tenacity * 450 * tenMult +
      ev.peelScore * 6 * peelMult +
      ev.teamImpactScore * 6 +
      penTriangleBonus +
      subclassItemBonus +
      bruiserSlotCoreBonus +
      kitAdjustment +
      antiHealBonus
    );
  }

  const gold = Math.max(1000, ev.stats.totalGold);
  const earlyImpact =
    slot <= 2
      ? ev.stats.abilityHaste * 6 +
        (ev.survivesBurst ? 250 : 0) +
        ev.teamImpactScore * 2
      : 0;
  return (
    (ev.comboBurst * burstMult + ev.autoDps * 2.2 * dpsMult) / Math.pow(gold / 3000, 0.15) +
    earlyImpact +
    dotDpsScore +
    dotAuraSynergyBonus +
    penTriangleBonus +
    subclassItemBonus +
    bruiserSlotCoreBonus +
    kitAdjustment +
    antiHealBonus +
    assassinLethalityBonus
  );
}
