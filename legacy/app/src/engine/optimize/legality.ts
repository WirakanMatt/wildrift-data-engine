import { analyzeChampionKit, isHybridChampion } from "../calculator";
import { MIN_KIT_AP_SHARE_FOR_AP_ITEMS, verifiedKitApShare } from "../calc/hybrid";
import type { Champion, ChampionArchetype, ChampionKitAnalysis, Item, TargetDummy } from "../types";
import { AD_ARTILLERY_FORBIDDEN_ITEM_IDS, AD_ARTILLERY_UNLOCKED_ITEM_IDS, AP_ASSASSIN_COSMIC_BLOCKED_IDS, AP_BATTLEMAGE_ICEBORN_BLOCKED_IDS, AP_ONLY_PEN_IDS, CRIT_DUELIST_ITEM_IDS, CRIT_SKIRMISHER_IDS, DEFENSIVE_BOOT_IDS, EARLY_TRAP_SLOT_1_IDS, ENCHANTER_SUPPORT_IDS, GALIO_MR_AP_TANK_PRIORITY_IDS, JUGGERNAUT_FORBIDDEN_BOOT_IDS, JUGGERNAUT_FORBIDDEN_ITEM_IDS, JUGGERNAUT_PRIORITY_IDS, MANA_BURN_ITEM_IDS, MELEE_AP_ASSASSIN_IDS, MELEE_BRUISER_SNOWBALL_BOOT_IDS, ON_HIT_MARKSMAN_IDS, PHYSICAL_ONLY_PEN_IDS, PURE_AP_GLASS_CANNON_IDS, PURE_CRIT_BLOCKED_ONHIT_IDS, PURE_LETHALITY_IDS, PURE_PCT_PEN_IDS, PURE_TANK_ARMOR_IDS, RESIST_DAMAGE_ITEM_IDS, SMOLDER_FORBIDDEN_ITEM_IDS, SYLAS_PRIORITY_IDS, WAVE4_BURN_ZONE_IDS, WAVE4_BURST_MAGE_IDS, ZERO_RESIST_PURE_HP_IDS, hasBonusResistAbilityScaling, isAdArtilleryCaster, isAdComboCasterDiver, isDoubleCritChampion, isManalessChampion, isMeleeBruiserFighterOrTank, isResistScalingWarden, isSnowballBootMode, isSupportChampion } from "./idSets";
import type { StrategyFocus } from "./strategyTypes";

export function isItemAllowedForArchetype(
  item: Item,
  champion: Champion,
  archetype: ChampionArchetype,
  focus: StrategyFocus | string,
  hasHeavyHealing = false,
  kitAnalysis?: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  const kit = kitAnalysis ?? analyzeChampionKit(champion);
  const cat = item.category ?? "";
  if (cat === "Untranslated CN" || item.englishVerified === false) return false;
  if (item.uniqueGroups.includes("support_quest")) {
    return isSupportChampion(champion, archetype);
  }
  // Kit rule (Modeled from verified 7.3 kits): AP items need AP ratios to pay off.
  const apShare = verifiedKitApShare(champion);
  if (apShare !== undefined && apShare < MIN_KIT_AP_SHARE_FOR_AP_ITEMS && cat === "AP / Mage") {
    return false;
  }
  if (item.rangedOnly && !champion.isRanged) return false;
  if (item.meleeOnly && champion.isRanged) return false;
  if (item.meleePreferred && (champion.isRanged || archetype === "Enchanter")) {
    return false;
  }
  if (
    isManalessChampion(champion) &&
    ((item.stats.mana ?? 0) > 0 ||
      item.uniqueGroups.includes("tear") ||
      MANA_BURN_ITEM_IDS.has(item.id))
  ) {
    return false;
  }

  // AD Artillery Casters (e.g. Jayce): hard-block pure tank zero-AD items, BORK, and Divine Sunderer
  // across ALL 4 modes, and save % Pen slot for Serylda's / LDR in Standard & Burst.
  const isArtilleryAd = isAdArtilleryCaster(champion, kit);
  if (isArtilleryAd) {
    if (AD_ARTILLERY_FORBIDDEN_ITEM_IDS.has(item.id)) {
      return false;
    }
    if (
      item.id === "black_cleaver" &&
      (focus === "Standard" || focus === "Burst")
    ) {
      return false;
    }
    if (item.id === "spear_of_shojin" && cid !== "smolder") {
      return false;
    }
  }

  // AD Assassins (e.g. Shadow Kayn, Zed, Talon, Kha'Zix): block Black Cleaver and Terminus in Standard and Burst
  // so Lethality pairs with Serylda's Grudge instead of bruiser Cleaver or on-hit Terminus.
  if (
    archetype === "ADAssassin" &&
    (item.id === "black_cleaver" || item.id === "terminus") &&
    (focus === "Standard" || focus === "Burst")
  ) {
    return false;
  }

  // Spell-Weaving Crit Casters: hard-block BORK, Black Cleaver, Runaan's, and Phantom Dancer on Smolder,
  // and hard-block Black Cleaver on all Crit Marksmen.
  if (cid === "smolder" && SMOLDER_FORBIDDEN_ITEM_IDS.has(item.id)) {
    return false;
  }
  if (
    archetype === "CritMarksman" &&
    (item.id === "black_cleaver" || item.id === "chempunk_chainsword")
  ) {
    return false;
  }

  // Auto-Attack / On-Hit Marksmen (e.g. Jinx, Kai'Sa, Vayne, Caitlyn, Ashe, Tristana):
  // hard-block Spear of Shojin and Black Cleaver (reserved for AD casters/bruisers).
  if (
    (archetype === "CritMarksman" ||
      kit.playstyleTag === "On-Hit Hypercarry Marksman") &&
    kit.needsAttackSpeed &&
    (item.id === "spear_of_shojin" || item.id === "black_cleaver")
  ) {
    return false;
  }

  // Double-Crit Melee Skirmishers (Yasuo, Yone): hard-block Trinity Force, Spear of Shojin, and Black Cleaver.
  if (
    isDoubleCritChampion(champion) &&
    (item.id === "trinity_force" ||
      item.id === "spear_of_shojin" ||
      item.id === "black_cleaver")
  ) {
    return false;
  }

  // Melee AP Assassins (Akali, Katarina, Evelynn, Fizz, Ekko, Kassadin):
  // hard-block long-range poke Horizon Focus and ult-zone Malignance,
  // and block Cosmic Drive in Standard / Burst on Akali, Katarina, and Evelynn.
  if (MELEE_AP_ASSASSIN_IDS.has(cid)) {
    if (item.id === "horizon_focus" || item.id === "malignance") {
      return false;
    }
    if (
      AP_ASSASSIN_COSMIC_BLOCKED_IDS.has(cid) &&
      item.id === "cosmic_drive" &&
      (focus === "Standard" || focus === "Burst")
    ) {
      return false;
    }
  }

  if (MELEE_AP_ASSASSIN_IDS.has(cid) && item.id === "nashors_tooth") {
    return false;
  }

  if (
    (WAVE4_BURN_ZONE_IDS.has(cid) || WAVE4_BURST_MAGE_IDS.has(cid)) &&
    item.id === "nashors_tooth"
  ) {
    return false;
  }
  if (
    cid === "sylas" &&
    (item.id === "iceborn_gauntlet" || item.id === "malignance")
  ) {
    return false;
  }

  // Burst Mages (APMage with low on-hit affinity): hard-block Nashor's Tooth & Dusk and Dawn,
  // and block Bloodletter's Curse outside Survivability on single-rotation burst mages.
  if (
    archetype === "APMage" &&
    kit.onHitAffinity < 0.45 &&
    (item.id === "nashors_tooth" || item.id === "dusk_and_dawn")
  ) {
    return false;
  }
  if (
    archetype === "APMage" &&
    kit.burnAffinity < 0.7 &&
    focus !== "Survivability" &&
    item.id === "bloodletters_curse"
  ) {
    return false;
  }

  // AD-Combo Caster Divers: hard-block Trinity Force / Dusk & Dawn always, and Divine Sunderer / BORK
  // in Standard, Balanced, Survive, and TeamImpact modes.
  if (isAdComboCasterDiver(champion, archetype, kit)) {
    if (item.id === "trinity_force" || item.id === "dusk_and_dawn") {
      return false;
    }
    if (
      !isSnowballBootMode(focus) &&
      (item.id === "divine_sunderer" || item.id === "blade_of_the_ruined_king")
    ) {
      return false;
    }
  } else if (
    kit.sheenAffinity < 0.3 &&
    !kit.needsAttackSpeed &&
    (champion.subclass === "Diver" ||
      champion.subclass === "Skirmisher" ||
      archetype === "ADFighter") &&
    (item.id === "trinity_force" || item.id === "dusk_and_dawn")
  ) {
    return false;
  }

  // Resist-Scaling Wardens (e.g. K'Sante, Ornn, Rammus, Malphite): hard-block pure-HP items without resists
  // across ALL 4 starter build modes.
  if (isResistScalingWarden(champion, kit) && ZERO_RESIST_PURE_HP_IDS.has(item.id)) {
    return false;
  }

  // AP Battlemage Iceborn Guardrail: block Iceborn Gauntlet on AP Mages and ranged/burn-focused Battlemages
  if (
    item.id === "iceborn_gauntlet" &&
    (archetype === "APMage" ||
      champion.isRanged ||
      champion.subclass === "Battlemage" ||
      (archetype === "APBruiser" && kit.burnAffinity >= 0.75) ||
      AP_BATTLEMAGE_ICEBORN_BLOCKED_IDS.has(cid))
  ) {
    return false;
  }

  if (ENCHANTER_SUPPORT_IDS.has(item.id) && archetype !== "Enchanter") {
    return false;
  }
  if (
    (archetype === "APMage" || archetype === "APBruiser" || archetype === "Enchanter") &&
    (PHYSICAL_ONLY_PEN_IDS.has(item.id) ||
      (item.uniqueGroups.includes("last_whisper") && item.id !== "terminus"))
  ) {
    return false;
  }
  if (
    (archetype === "CritMarksman" ||
      archetype === "ADAssassin" ||
      (archetype === "ADFighter" && !isHybridChampion(champion))) &&
    (AP_ONLY_PEN_IDS.has(item.id) ||
      (item.uniqueGroups.includes("void_pen") && item.id !== "terminus"))
  ) {
    return false;
  }
  if (
    !isArtilleryAd &&
    (archetype === "ADFighter" ||
      archetype === "APBruiser" ||
      (!champion.isRanged && isHybridChampion(champion))) &&
    PURE_LETHALITY_IDS.has(item.id)
  ) {
    return false;
  }
  if (isArtilleryAd && AD_ARTILLERY_UNLOCKED_ITEM_IDS.has(item.id)) {
    return true;
  }

  // Subclass-aware itemization guardrails
  if (champion.subclass === "Juggernaut") {
    if (JUGGERNAUT_FORBIDDEN_ITEM_IDS.has(item.id)) return false;
    if (cat === "Crit / Marksman") return false;
    // Percent armor pen (Serylda's Grudge) fits ability-based juggernauts; flat lethality does not.
    // Measured: Serylda's Grudge on Volibear in GM games (owner screenshots, Global 7.3).
    if (cat === "Lethality" && !((item.stats.percentArmorPen ?? 0) > 0)) return false;
    if (JUGGERNAUT_PRIORITY_IDS.has(item.id)) return true;
    if (
      cat === "Tank / Survival" &&
      ((item.stats.hp ?? 0) > 0 || (item.stats.armor ?? 0) + (item.stats.mr ?? 0) > 0)
    ) {
      return true;
    }
  } else if (champion.subclass === "Diver") {
    if (cat === "Crit / Marksman") return false;
  } else if (champion.subclass === "Skirmisher") {
    if (
      !CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase()) &&
      CRIT_DUELIST_ITEM_IDS.has(item.id)
    ) {
      return false;
    }
  }

  if (cid === "galio") {
    if (item.id === "iceborn_gauntlet") return false;
    if (GALIO_MR_AP_TANK_PRIORITY_IDS.has(item.id)) return true;
  }
  if (cid === "sylas") {
    if (item.id === "malignance") return false;
    if (SYLAS_PRIORITY_IDS.has(item.id)) return true;
  }
  if (
    archetype === "CritMarksman" &&
    !ON_HIT_MARKSMAN_IDS.has(cid) &&
    (focus === "Standard" || focus === "Burst") &&
    PURE_CRIT_BLOCKED_ONHIT_IDS.has(item.id)
  ) {
    return false;
  }

  // Champions whose abilities scale with bonusArmor/bonusMR (e.g. K'Sante, Ornn, Rammus, Malphite, Galio)
  // retain high-resist damage items across variants including Pure Burst rather than forcing low-synergy AD/AP items.
  if (
    hasBonusResistAbilityScaling(champion) &&
    RESIST_DAMAGE_ITEM_IDS.has(item.id)
  ) {
    return true;
  }

  switch (archetype) {
    case "Enchanter": {
      if (item.id === "warmogs_armor" && cid !== "soraka") {
        return false;
      }
      if (
        item.id === "void_staff" ||
        item.id === "infinity_orb" ||
        item.id === "riftmaker"
      ) {
        return false;
      }
      if (cat === "Support" || (item.stats.healShieldPower ?? 0) > 0) return true;
      if (cat === "AP / Mage") {
        return (
          (item.stats.abilityHaste ?? 0) > 0 ||
          (item.stats.mana ?? 0) > 0 ||
          item.id === "rabadons_deathcap" ||
          item.id === "morellonomicon" ||
          item.id === "rylais_crystal_scepter"
        );
      }
      if ((focus === "Survivability" || focus === "SustainedDPS") && cat === "Tank / Survival") {
        return (
          (item.teamImpactBonus ?? 0) > 0 ||
          (item.utilityTags ?? []).some((t) =>
            t.includes("Peel") || t.includes("Heal") || t.includes("Buff")
          )
        );
      }
      return false;
    }
    case "VanguardTank": {
      if (
        item.id === "liandrys_torment" &&
        (cid === "amumu" || kit.burnAffinity >= 0.75)
      ) {
        return focus !== "Survivability";
      }
      if (PURE_AP_GLASS_CANNON_IDS.has(item.id)) return false;
      if (cat === "Tank / Survival") return true;
      if (cat === "Support") return true;
      return false;
    }
    case "APBruiser": {
      if (cat === "AP / Mage") return true;
      if (cat === "Tank / Survival") {
        return (
          focus === "Survivability" ||
          (item.stats.hp ?? 0) >= 250 ||
          (hasHeavyHealing && item.id === "thornmail")
        );
      }
      return false;
    }
    case "APMage": {
      if (cat === "AP / Mage") return true;
      if (focus === "Survivability" && cat === "Tank / Survival") return true;
      return (item.stats.ap ?? 0) > 0 && cat !== "Support";
    }
    case "CritMarksman": {
      if (cat === "Crit / Marksman" || cat === "AD / Fighter" || cat === "Lethality") {
        return true;
      }
      if (
        item.id === "nashors_tooth" &&
        isHybridChampion(champion) &&
        kit.onHitAffinity >= 0.65
      ) {
        return true;
      }
      if (focus === "Survivability" && cat === "Tank / Survival") {
        return (item.stats.armor ?? 0) + (item.stats.mr ?? 0) > 0;
      }
      return (item.stats.critChance ?? 0) > 0;
    }
    case "ADAssassin": {
      if (cat === "Lethality" || cat === "AD / Fighter") {
        return true;
      }
      if (cat === "Crit / Marksman") {
        return (
          (item.stats.flatArmorPen ?? 0) > 0 ||
          champion.id.toLowerCase() === "akshan"
        );
      }
      if (focus === "Survivability" && cat === "Tank / Survival") return true;
      return false;
    }
    case "ADFighter":
    default: {
      if (cat === "AD / Fighter") {
        return true;
      }
      if (cat === "Crit / Marksman" || cat === "Lethality") {
        if (champion.subclass === "Diver") {
          return hasHeavyHealing && item.id === "mortal_reminder";
        }
        return true;
      }
      if (!champion.isRanged && isHybridChampion(champion)) {
        if (
          item.id === "dusk_and_dawn" ||
          item.id === "riftmaker" ||
          (focus === "SustainedDPS" && item.id === "nashors_tooth")
        ) {
          return true;
        }
      }
      if (cat === "Tank / Survival") {
        return (
          focus === "Survivability" ||
          item.id === "amaranths_twinguard" ||
          (item.id === "iceborn_gauntlet" && champion.subclass !== "Diver") ||
          (hasHeavyHealing && item.id === "thornmail")
        );
      }
      return false;
    }
  }
}

export function isBootAllowedForArchetype(
  boot: Item,
  archetype: ChampionArchetype | "ALL",
  focus: StrategyFocus | string,
  champion?: Champion
): boolean {
  if (champion && isAdArtilleryCaster(champion)) {
    if (focus === "Survivability") {
      return DEFENSIVE_BOOT_IDS.has(boot.id);
    }
    return (
      boot.id === "armorcrusher_boots" ||
      boot.id === "boots_of_dynamism" ||
      boot.id === "crimson_lucidity" ||
      boot.id === "ionian_boots" ||
      boot.id === "gluttonous_greaves" ||
      boot.id === "immortal_treads" ||
      DEFENSIVE_BOOT_IDS.has(boot.id)
    );
  }
  if (champion?.subclass === "Juggernaut" && JUGGERNAUT_FORBIDDEN_BOOT_IDS.has(boot.id)) {
    return false;
  }
  if (champion && isDoubleCritChampion(champion)) {
    if (boot.id === "armorcrusher_boots") {
      return false;
    }
    if (focus === "Survivability" || focus === "Survive") {
      return (
        boot.id === "immortal_treads" || DEFENSIVE_BOOT_IDS.has(boot.id)
      );
    }
    return (
      boot.id === "gunmetal_greaves" ||
      boot.id === "berserkers_greaves" ||
      boot.id === "immortal_treads" ||
      DEFENSIVE_BOOT_IDS.has(boot.id)
    );
  }
  if (isMeleeBruiserFighterOrTank(archetype, champion)) {
    // Keep Gunmetal Greaves / Berserker's Greaves strictly on ranged marksmen / pure on-hit duelists
    if (boot.id === "gunmetal_greaves" || boot.id === "berserkers_greaves") {
      return false;
    }
    // In Standard / Balanced / Survive / TeamImpact modes, restrict melee bruisers/fighters/tanks to Armor/MR defensive boots
    if (!isSnowballBootMode(focus)) {
      return DEFENSIVE_BOOT_IDS.has(boot.id);
    }
    // Unlock snowball offensive boots only in Burst / SustainedDPS limit-testing modes
    return (
      DEFENSIVE_BOOT_IDS.has(boot.id) ||
      MELEE_BRUISER_SNOWBALL_BOOT_IDS.has(boot.id) ||
      boot.id === "ionian_boots" ||
      boot.id === "boots_of_mana" ||
      boot.id === "boots_of_dynamism" ||
      boot.id === "gluttonous_greaves"
    );
  }
  switch (archetype) {
    case "ALL":
      return true;
    case "Enchanter":
      return (
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "boots_of_mana" ||
        boot.id === "spellslingers_shoes" ||
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance"
      );
    case "VanguardTank":
      return (
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity"
      );
    case "APMage":
      return (
        boot.id === "boots_of_mana" ||
        boot.id === "spellslingers_shoes" ||
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "immortal_treads" ||
        (focus === "Survivability" &&
          (boot.id === "plated_steelcaps" || boot.id === "armored_advance"))
      );
    case "APBruiser":
      return (
        boot.id === "boots_of_mana" ||
        boot.id === "spellslingers_shoes" ||
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance" ||
        boot.id === "immortal_treads"
      );
    case "CritMarksman": {
      const kit = champion ? analyzeChampionKit(champion) : undefined;
      if (kit?.needsAttackSpeed) {
        if (focus === "Survivability" || focus === "Survive") {
          return (
            boot.id === "immortal_treads" || DEFENSIVE_BOOT_IDS.has(boot.id)
          );
        }
        return boot.id === "gunmetal_greaves";
      }
      const casterNoAs = Boolean(champion && !kit?.needsAttackSpeed);
      return (
        boot.id === "berserkers_greaves" ||
        boot.id === "gunmetal_greaves" ||
        boot.id === "gluttonous_greaves" ||
        boot.id === "immortal_treads" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance" ||
        boot.id === "boots_of_dynamism" ||
        boot.id === "armorcrusher_boots" ||
        (casterNoAs &&
          (boot.id === "crimson_lucidity" || boot.id === "ionian_boots"))
      );
    }
    case "ADAssassin":
      return (
        boot.id === "boots_of_dynamism" ||
        boot.id === "armorcrusher_boots" ||
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "gluttonous_greaves" ||
        boot.id === "immortal_treads" ||
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity"
      );
    case "ADFighter":
    default:
      return (
        boot.id === "boots_of_dynamism" ||
        boot.id === "armorcrusher_boots" ||
        boot.id === "plated_steelcaps" ||
        boot.id === "armored_advance" ||
        boot.id === "mercurys_treads" ||
        boot.id === "chainlaced_crushers" ||
        boot.id === "gluttonous_greaves" ||
        boot.id === "immortal_treads" ||
        boot.id === "ionian_boots" ||
        boot.id === "crimson_lucidity"
      );
  }
}

export function isCandidateAllowedAtSlot(
  cand: Item,
  slot: number,
  archetype: ChampionArchetype,
  _focus: StrategyFocus,
  evalTarget?: TargetDummy,
  champion?: Champion,
  chosenItems: Item[] = [],
  kitAnalysis?: ChampionKitAnalysis
): boolean {
  if (
    cand.uniqueGroups.includes("support_quest") &&
    chosenItems.some((it) => it.uniqueGroups.includes("support_quest"))
  ) {
    return false;
  }
  if (
    champion &&
    isDoubleCritChampion(champion) &&
    (cand.stats.critChance ?? 0) > 0
  ) {
    const chosenCritItems = chosenItems.filter(
      (it) => (it.stats.critChance ?? 0) > 0
    ).length;
    if (chosenCritItems >= 2) {
      return false;
    }
  }
  if (cand.id === "infinity_edge") {
    const chosenCritChance = chosenItems.reduce(
      (sum, it) => sum + (it.stats.critChance ?? 0),
      0
    );
    const resolvedKit =
      kitAnalysis ?? (champion ? analyzeChampionKit(champion) : undefined);
    if (
      chosenCritChance < 0.15 &&
      (resolvedKit?.critAffinity ?? 0) < 0.85 &&
      !(champion && isDoubleCritChampion(champion))
    ) {
      return false;
    }
  }
  const allowBonusResistItem =
    Boolean(champion && hasBonusResistAbilityScaling(champion)) &&
    RESIST_DAMAGE_ITEM_IDS.has(cand.id);
  if (
    !allowBonusResistItem &&
    archetype === "APBruiser" &&
    slot < 3 &&
    PURE_TANK_ARMOR_IDS.has(cand.id)
  ) {
    return false;
  }
  if (
    !allowBonusResistItem &&
    cand.id === "amaranths_twinguard" &&
    slot < 2 &&
    archetype !== "VanguardTank"
  ) {
    return false;
  }
  if (
    slot === 0 &&
    (EARLY_TRAP_SLOT_1_IDS.has(cand.id) || PURE_PCT_PEN_IDS.has(cand.id)) &&
    !(champion && isDoubleCritChampion(champion) && cand.id === "infinity_edge")
  ) {
    return false;
  }
  const isHeavyTankTarget =
    (evalTarget?.armor ?? 0) >= 150 || (evalTarget?.mr ?? 0) >= 130;
  if (slot === 1 && !isHeavyTankTarget && PURE_PCT_PEN_IDS.has(cand.id)) {
    return false;
  }
  if (archetype === "Enchanter" && cand.id === "rabadons_deathcap" && slot < 4) {
    return false;
  }
  return true;
}
