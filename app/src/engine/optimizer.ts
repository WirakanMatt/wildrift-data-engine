import {
  computeCounterTriangleContext,
  evaluateBuild,
  inferChampionArchetype,
  isHybridChampion,
  type CounterTriangleContext,
} from "./calculator";
import type {
  BuildConfig,
  Champion,
  ChampionArchetype,
  EvaluationResult,
  Item,
  Rune,
  RunePage,
  TargetDummy,
  ThreatProfile,
} from "./types";

export interface GeneratedStarterBuild {
  id: string;
  label: string;
  focus: "Standard" | "Anti-Tank" | "Survivability";
  archetype: ChampionArchetype;
  description: string;
  build: BuildConfig;
  evaluation: EvaluationResult;
}

export interface HybridThreeWayComparison {
  adBuild: GeneratedStarterBuild;
  apBuild: GeneratedStarterBuild;
  hybridBuild: GeneratedStarterBuild;
}

const TANK_DUMMY: TargetDummy = {
  maxHP: 3800,
  bonusHP: 1600,
  armor: 210,
  mr: 110,
};

const ENCHANTER_SUPPORT_IDS = new Set([
  "ardent_censer",
  "staff_of_flowing_waters",
  "harmonic_echo",
  "echoes_of_helia",
  "diadem_of_songs",
  "whispering_circlet",
]);

const PURE_AP_GLASS_CANNON_IDS = new Set([
  "void_staff",
  "infinity_orb",
  "rabadons_deathcap",
  "riftmaker",
]);

const EARLY_TRAP_SLOT_1_IDS = new Set([
  "rabadons_deathcap",
  "void_staff",
  "cryptbloom",
  "lord_dominiks_regards",
  "mortal_reminder",
  "seryldas_grudge",
  "infinity_edge",
  "amaranths_twinguard",
  "warmogs_armor",
]);

const TRUE_SLOT_1_SPIKE_IDS = new Set([
  "trinity_force",
  "eclipse",
  "dusk_and_dawn",
  "sundered_sky",
  "black_cleaver",
  "blade_of_the_ruined_king",
  "ludens_echo",
  "rod_of_ages",
  "riftmaker",
  "lich_bane",
  "heartsteel",
  "sunfire_aegis",
  "zekes_convergence",
  "echoes_of_helia",
  "harmonic_echo",
  "nashors_tooth",
  "youmuus_ghostblade",
  "stormrazor",
  "bloodthirster",
  "essence_reaver",
  "cosmic_drive",
  "malignance",
]);

const PHYSICAL_ONLY_PEN_IDS = new Set([
  "black_cleaver",
  "seryldas_grudge",
  "lord_dominiks_regards",
  "mortal_reminder",
  "armorcrusher_boots",
]);

const AP_SCALING_CORE_IDS = new Set([
  "riftmaker",
  "rabadons_deathcap",
  "void_staff",
  "cryptbloom",
  "bloodletters_curse",
]);

const DEDICATED_DEFENSIVE_IDS = new Set([
  "amaranths_twinguard",
  "steraks_gage",
  "deaths_dance",
  "maw_of_malmortius",
  "guardian_angel",
  "warmogs_armor",
  "gargoyle_stoneplate",
  "force_of_nature",
  "spirit_visage",
  "kaenic_rookern",
  "randuins_omen",
  "frozen_heart",
  "thornmail",
  "iceborn_gauntlet",
  "banshees_veil",
  "unending_despair",
  "radiant_virtue",
]);

const T3_BOOT_IDS = new Set([
  "chainlaced_crushers",
  "armored_advance",
  "gunmetal_greaves",
  "armorcrusher_boots",
  "immortal_treads",
  "crimson_lucidity",
  "spellslingers_shoes",
]);

const PURE_PCT_PEN_SLOT_2_IDS = new Set([
  "void_staff",
  "lord_dominiks_regards",
  "mortal_reminder",
  "seryldas_grudge",
]);

const PURE_TANK_ARMOR_IDS = new Set([
  "iceborn_gauntlet",
  "thornmail",
  "randuins_omen",
  "frozen_heart",
  "sunfire_aegis",
  "heartsteel",
  "dawnshroud",
]);

const PURE_LETHALITY_IDS = new Set([
  "serpents_fang",
  "duskblade_of_draktharr",
  "youmuus_ghostblade",
  "edge_of_night",
  "hubris",
  "the_collector",
]);

const ARMOR_PEN_SHRED_IDS = new Set([
  "black_cleaver",
  "mortal_reminder",
  "lord_dominiks_regards",
  "seryldas_grudge",
  "terminus",
]);

const JUGGERNAUT_FORBIDDEN_ITEM_IDS = new Set([
  "stormrazor",
  "infinity_edge",
  "rapid_firecannon",
  "phantom_dancer",
  "runaans_hurricane",
  "navori_quickblades",
  "yun_tal_wildarrows",
  "hexoptics_c44",
  "galeforce",
  "immortal_shieldbow",
  "essence_reaver",
  "guinsoos_rageblade",
  "duskblade_of_draktharr",
  "youmuus_ghostblade",
  "the_collector",
  "edge_of_night",
  "serpents_fang",
  "hubris",
]);

const JUGGERNAUT_FORBIDDEN_BOOT_IDS = new Set([
  "armorcrusher_boots",
  "boots_of_dynamism",
  "gunmetal_greaves",
  "berserkers_greaves",
]);

const JUGGERNAUT_PRIORITY_IDS = new Set([
  "dusk_and_dawn",
  "riftmaker",
  "trinity_force",
  "black_cleaver",
  "steraks_gage",
  "overlords_bloodmail",
  "warmogs_armor",
  "amaranths_twinguard",
  "spirit_visage",
  "force_of_nature",
  "randuins_omen",
  "dead_mans_plate",
  "immortal_treads",
  "chainlaced_crushers",
  "armored_advance",
]);

const DIVER_PRIORITY_IDS = new Set([
  "eclipse",
  "trinity_force",
  "sundered_sky",
  "black_cleaver",
  "spear_of_shojin",
  "deaths_dance",
  "steraks_gage",
  "maw_of_malmortius",
]);

const CRIT_SKIRMISHER_IDS = new Set([
  "yasuo",
  "yone",
  "tryndamere",
  "nilah",
]);

const CRIT_DUELIST_ITEM_IDS = new Set([
  "infinity_edge",
  "immortal_shieldbow",
  "phantom_dancer",
  "stormrazor",
  "rapid_firecannon",
  "runaans_hurricane",
  "navori_quickblades",
  "yun_tal_wildarrows",
  "hexoptics_c44",
  "galeforce",
  "essence_reaver",
  "bloodthirster",
]);

const ONHIT_SKIRMISHER_PRIORITY_IDS = new Set([
  "trinity_force",
  "dusk_and_dawn",
  "blade_of_the_ruined_king",
  "riftmaker",
  "nashors_tooth",
  "terminus",
  "deaths_dance",
]);

function defaultRuneTemplate(
  archetype: ChampionArchetype,
  focus: "Standard" | "Anti-Tank" | "Survivability",
  isManaless: boolean,
  allRunes: Rune[],
  isMeleeHybrid = false
): { keystoneId: string; keystoneStacks: number; runePage: RunePage } {
  const runeIds = new Set(allRunes.map((r) => r.id));
  const pick = (preferred: string, fallback: string) =>
    runeIds.has(preferred) ? preferred : fallback;

  let keystoneId = "conqueror";
  let runePage: RunePage;

  if (archetype === "Enchanter") {
    keystoneId =
      focus === "Survivability"
        ? pick("guardian", pick("aery", "conqueror"))
        : pick("aery", pick("arcane_comet", "first_strike"));
    runePage = {
      primaryTree: "Sorcery",
      primaryRow1: isManaless
        ? pick("axiom_arcanist", "botanist")
        : pick("manaflow_band", "axiom_arcanist"),
      primaryRow2: pick("transcendence", "celerity"),
      primaryRow3: pick("gathering_storm", "scorch"),
      secondaryTree: "Resolve",
      secondaryRune: pick("revitalize", "bone_plating"),
    };
  } else if (archetype === "VanguardTank") {
    keystoneId =
      focus === "Anti-Tank"
        ? pick("grasp_of_the_undying", pick("ice_overlord", "conqueror"))
        : focus === "Survivability"
        ? pick("ice_overlord", pick("guardian", "grasp_of_the_undying"))
        : pick("ice_overlord", pick("grasp_of_the_undying", "conqueror"));
    const usePrecisionSec = focus === "Anti-Tank" && runeIds.has("legend_haste");
    runePage = {
      primaryTree: "Resolve",
      primaryRow1: pick("unshakeable", "courage_of_the_colossus"),
      primaryRow2: pick("bone_plating", "second_wind"),
      primaryRow3: pick("overgrowth", "perseverance"),
      secondaryTree: usePrecisionSec ? "Precision" : "Sorcery",
      secondaryRune: usePrecisionSec
        ? pick("legend_haste", "triumph")
        : pick("transcendence", "gathering_storm"),
    };
  } else if (archetype === "APBruiser") {
    keystoneId = pick("conqueror", "electrocute");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("battle_zeal", "brutal"),
      primaryRow2: pick("cut_down", "last_stand"),
      primaryRow3: pick("legend_haste", "legend_bloodline"),
      secondaryTree: "Resolve",
      secondaryRune: pick("overgrowth", "unshakeable"),
    };
  } else if (archetype === "ADAssassin" && !isMeleeHybrid) {
    keystoneId =
      focus === "Survivability"
        ? pick("conqueror", pick("first_strike", "electrocute"))
        : pick("first_strike", pick("electrocute", "conqueror"));
    runePage = {
      primaryTree: "Domination",
      primaryRow1: pick("sudden_impact", "cheap_shot"),
      primaryRow2: pick("chain_assault", "tyrant"),
      primaryRow3: pick("eyeball_collector", "relentless_hunter"),
      secondaryTree: "Precision",
      secondaryRune: pick("cut_down", "coup_de_grace"),
    };
  } else if (archetype === "CritMarksman") {
    keystoneId =
      focus === "Survivability"
        ? pick("fleet_footwork", "lethal_tempo")
        : focus === "Anti-Tank"
        ? pick("lethal_tempo", "empowerment")
        : pick("lethal_tempo", "empowerment");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("brutal", "triumph"),
      primaryRow2: pick("cut_down", "coup_de_grace"),
      primaryRow3: pick("legend_alacrity", "legend_bloodline"),
      secondaryTree: focus === "Survivability" ? "Resolve" : "Domination",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("eyeball_collector", "sudden_impact"),
    };
  } else if (archetype === "APMage") {
    keystoneId =
      focus === "Survivability"
        ? pick("first_strike", pick("arcane_comet", "conqueror"))
        : pick("arcane_comet", pick("first_strike", "conqueror"));
    const useResolveSec =
      focus === "Survivability" &&
      (runeIds.has("perseverance") || runeIds.has("overgrowth"));
    const useDomSec = !useResolveSec && runeIds.has("cheap_shot");
    runePage = {
      primaryTree: "Sorcery",
      primaryRow1: isManaless
        ? pick("axiom_arcanist", "botanist")
        : pick("manaflow_band", "axiom_arcanist"),
      primaryRow2: pick("transcendence", "absolute_focus"),
      primaryRow3: pick("gathering_storm", "scorch"),
      secondaryTree: useResolveSec
        ? "Resolve"
        : useDomSec
        ? "Domination"
        : "Precision",
      secondaryRune: useResolveSec
        ? pick("perseverance", "overgrowth")
        : useDomSec
        ? pick("cheap_shot", "eyeball_collector")
        : pick("cut_down", "coup_de_grace"),
    };
  } else {
    // ADFighter
    keystoneId = pick("conqueror", "empowerment");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("brutal", "triumph"),
      primaryRow2:
        focus === "Anti-Tank"
          ? pick("cut_down", "last_stand")
          : pick("last_stand", "cut_down"),
      primaryRow3: pick("legend_haste", "legend_alacrity"),
      secondaryTree: "Resolve",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("overgrowth", "bone_plating"),
    };
  }

  const finalKeystone = runeIds.has(keystoneId)
    ? keystoneId
    : allRunes.find((r) => r.slot === "keystone")?.id ?? "none";
  const keystoneObj = allRunes.find((r) => r.id === finalKeystone);

  return {
    keystoneId: finalKeystone,
    keystoneStacks: keystoneObj?.maxStacks ?? 0,
    runePage,
  };
}

function isBootItem(item: Item): boolean {
  if (item.tier === "enchant") return false;
  return item.uniqueGroups.includes("boots") || item.category === "Boots";
}

function isT3Boot(item: Item): boolean {
  return T3_BOOT_IDS.has(item.id) || item.name.includes("(T3)");
}

function hasSplitPenConflict(
  cand: Item,
  archetype: ChampionArchetype,
  chosenItems: Item[]
): boolean {
  const isApArchetype = archetype === "APMage" || archetype === "APBruiser";
  const hasApCore = chosenItems.some((it) => AP_SCALING_CORE_IDS.has(it.id));
  const totalChosenAp = chosenItems.reduce((s, it) => s + (it.stats.ap ?? 0), 0);
  const totalChosenAd = chosenItems.reduce((s, it) => s + (it.stats.ad ?? 0), 0);
  const isApLeaning = isApArchetype || hasApCore || totalChosenAp > totalChosenAd + 30;

  if (isApLeaning && PHYSICAL_ONLY_PEN_IDS.has(cand.id)) {
    return true;
  }
  const hasPhysPen = chosenItems.some((it) => PHYSICAL_ONLY_PEN_IDS.has(it.id));
  if (hasPhysPen && AP_SCALING_CORE_IDS.has(cand.id)) {
    return true;
  }
  return false;
}

function isItemAllowedForArchetype(
  item: Item,
  champion: Champion,
  archetype: ChampionArchetype,
  focus: "Standard" | "Anti-Tank" | "Survivability"
): boolean {
  const cat = item.category ?? "";
  if (cat === "Untranslated CN" || item.englishVerified === false) return false;
  if (item.rangedOnly && !champion.isRanged) return false;
  if (item.meleeOnly && champion.isRanged) return false;
  if (item.meleePreferred && (champion.isRanged || archetype === "Enchanter")) {
    return false;
  }

  if (ENCHANTER_SUPPORT_IDS.has(item.id) && archetype !== "Enchanter") {
    return false;
  }
  if ((archetype === "APMage" || archetype === "APBruiser") && PHYSICAL_ONLY_PEN_IDS.has(item.id)) {
    return false;
  }
  if (
    (archetype === "ADFighter" ||
      archetype === "APBruiser" ||
      (!champion.isRanged && isHybridChampion(champion))) &&
    PURE_LETHALITY_IDS.has(item.id)
  ) {
    return false;
  }

  // Subclass-aware itemization guardrails
  if (champion.subclass === "Juggernaut") {
    if (JUGGERNAUT_FORBIDDEN_ITEM_IDS.has(item.id)) return false;
    if (cat === "Crit / Marksman" || cat === "Lethality") return false;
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

  switch (archetype) {
    case "Enchanter": {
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
      if (focus !== "Standard" && cat === "Tank / Survival") {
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
      if (PURE_AP_GLASS_CANNON_IDS.has(item.id)) return false;
      if (cat === "Tank / Survival") return true;
      if (cat === "Support") return true;
      return false;
    }
    case "APBruiser": {
      if (cat === "AP / Mage") return true;
      if (cat === "Tank / Survival") {
        return focus === "Survivability" || (item.stats.hp ?? 0) >= 250;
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
      if (focus === "Survivability" && cat === "Tank / Survival") {
        return (item.stats.armor ?? 0) + (item.stats.mr ?? 0) > 0;
      }
      return (item.stats.critChance ?? 0) > 0;
    }
    case "ADAssassin": {
      if (cat === "Lethality" || cat === "AD / Fighter" || cat === "Crit / Marksman") {
        return true;
      }
      if (focus === "Survivability" && cat === "Tank / Survival") return true;
      return false;
    }
    case "ADFighter":
    default: {
      if (cat === "AD / Fighter" || cat === "Crit / Marksman" || cat === "Lethality") {
        return true;
      }
      if (cat === "Tank / Survival") {
        return (
          focus === "Survivability" ||
          item.id === "amaranths_twinguard" ||
          item.id === "iceborn_gauntlet"
        );
      }
      return false;
    }
  }
}

function isBootAllowedForArchetype(
  boot: Item,
  archetype: ChampionArchetype | "ALL",
  focus: "Standard" | "Anti-Tank" | "Survivability",
  champion?: Champion
): boolean {
  if (champion?.subclass === "Juggernaut" && JUGGERNAUT_FORBIDDEN_BOOT_IDS.has(boot.id)) {
    return false;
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
        boot.id === "immortal_treads" ||
        boot.id === "berserkers_greaves" ||
        boot.id === "gunmetal_greaves"
      );
    case "CritMarksman":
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
        boot.id === "armorcrusher_boots"
      );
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
        boot.id === "crimson_lucidity" ||
        boot.id === "berserkers_greaves" ||
        boot.id === "gunmetal_greaves"
      );
  }
}

function isCandidateAllowedAtSlot(
  cand: Item,
  slot: number,
  archetype: ChampionArchetype,
  focus: "Standard" | "Anti-Tank" | "Survivability"
): boolean {
  if (
    archetype === "APBruiser" &&
    slot < 3 &&
    PURE_TANK_ARMOR_IDS.has(cand.id)
  ) {
    return false;
  }
  if (
    cand.id === "amaranths_twinguard" &&
    slot < 2 &&
    archetype !== "VanguardTank"
  ) {
    return false;
  }
  if (slot === 0 && EARLY_TRAP_SLOT_1_IDS.has(cand.id)) {
    return false;
  }
  if (slot === 1 && focus !== "Anti-Tank" && PURE_PCT_PEN_SLOT_2_IDS.has(cand.id)) {
    return false;
  }
  if (archetype === "Enchanter" && cand.id === "rabadons_deathcap" && slot < 4) {
    return false;
  }
  return true;
}

function scoreEvaluation(
  ev: EvaluationResult,
  archetype: ChampionArchetype,
  focus: "Standard" | "Anti-Tank" | "Survivability",
  slot: number,
  counterCtx?: CounterTriangleContext,
  champion?: Champion,
  candItem?: Item
): number {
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

  let subclassItemBonus = 0;
  if (candItem && champion?.subclass === "Juggernaut" && JUGGERNAUT_PRIORITY_IDS.has(candItem.id)) {
    subclassItemBonus = 95;
  } else if (candItem && champion?.subclass === "Diver" && DIVER_PRIORITY_IDS.has(candItem.id)) {
    subclassItemBonus = 95;
  } else if (
    candItem &&
    champion?.subclass === "Skirmisher" &&
    !CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase()) &&
    ONHIT_SKIRMISHER_PRIORITY_IDS.has(candItem.id)
  ) {
    subclassItemBonus = 95;
  }

  if (archetype === "Enchanter") {
    let base =
      ev.healShieldPerSec * 14 * hsMult +
      ev.teamImpactScore * 8 +
      ev.peelScore * 4 * peelMult +
      ev.stats.abilityHaste * 6 +
      ev.stats.maxHP * 0.12 * ehpMult +
      ev.comboBurst * 0.15;
    if (focus === "Anti-Tank") {
      base +=
        ev.peelScore * 10 * peelMult +
        (tags.has("Team Damage Amp") ? 180 : 0) +
        (tags.has("Anti-Heal") ? 140 : 0) +
        (tags.has("Peel / CC") || tags.has("Slow / Peel") ? 120 : 0);
    } else if (focus === "Survivability") {
      base += ev.weightedEHP * 0.18 * ehpMult + ev.healShieldPerSec * 4 * hsMult + survBonus;
    }
    return base + subclassItemBonus;
  }

  if (archetype === "VanguardTank") {
    const ehpShift = Math.max(0, ehpMult - 1);
    let base =
      ev.weightedEHP * 0.45 * ehpMult +
      ev.teamImpactScore * 14 +
      ev.peelScore * 12 * peelMult +
      ev.stats.abilityHaste * 8 +
      ev.stats.tenacity * 400 * tenMult +
      (ehpShift > 0 && ev.survivesBurst ? 450 * ehpShift : 0) +
      ev.comboBurst * 0.25;
    if (focus === "Anti-Tank") {
      base +=
        ev.peelScore * 12 * peelMult +
        ev.comboBurst * 0.35 +
        (tags.has("Peel / AS Slow") ? 180 : 0) +
        (tags.has("Team Damage Amp") ? 160 : 0) +
        (tags.has("Anti-Heal") ? 140 : 0);
    } else if (focus === "Survivability") {
      base +=
        ev.weightedEHP * 0.4 * ehpMult +
        ev.stats.tenacity * 400 * tenMult +
        (ev.survivesBurst ? 500 : 0);
    }
    return base + subclassItemBonus;
  }

  if (archetype === "ADFighter" || archetype === "APBruiser") {
    const offense = ev.comboBurst * burstMult + ev.autoDps * 2.2 * dpsMult;
    const ehpShift = Math.max(0, ehpMult - 1);
    const tenShift = Math.max(0, tenMult - 1);
    const ehpExponent = 0.55 + ehpShift * 0.55;
    const bruiserCore =
      offense * Math.pow(ev.weightedEHP / 2200, ehpExponent) +
      ev.weightedEHP * 0.5 * ehpShift +
      ev.stats.abilityHaste * 14 +
      ev.stats.tenacity * (250 + 950 * tenShift) * tenShift +
      (ehpShift > 0 && ev.survivesBurst ? 600 * ehpShift : 0) +
      ev.teamImpactScore * 5 +
      penTriangleBonus +
      subclassItemBonus;
    if (focus === "Survivability") {
      return (
        bruiserCore +
        ev.weightedEHP * 0.25 * ehpMult +
        ev.stats.tenacity * 350 * tenMult +
        (ev.survivesBurst ? 450 : 0)
      );
    }
    return bruiserCore;
  }

  // ADAssassin, CritMarksman, APMage
  if (focus === "Survivability") {
    return (
      (ev.comboBurst * burstMult + ev.autoDps * 2.0 * dpsMult) *
        Math.pow((ev.weightedEHP * ehpMult) / 2200, 0.85) +
      (ev.survivesBurst ? 500 : 0) +
      ev.stats.tenacity * 450 * tenMult +
      ev.peelScore * 8 * peelMult +
      ev.teamImpactScore * 10 +
      penTriangleBonus +
      subclassItemBonus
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
    penTriangleBonus +
    subclassItemBonus
  );
}

interface OptimizeCustomOptions {
  runeOverride?: { keystoneId: string; keystoneStacks: number; runePage: RunePage };
  customScorer?: (ev: EvaluationResult, slot: number) => number;
  slotConstraint?: (
    cand: Item,
    slot: number,
    chosenItems: Item[]
  ) => boolean;
  bootFilterArchetype?: ChampionArchetype | "ALL";
  enforceBruiserFloors?: boolean;
}

function optimizeSingleBuild(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: "Standard" | "Anti-Tank" | "Survivability",
  corePool: Item[],
  bootPool: Item[],
  allItems: Item[],
  allRunes: Rune[],
  evalTarget: TargetDummy,
  evalThreat: ThreatProfile,
  isManaless: boolean,
  options: OptimizeCustomOptions = {}
): BuildConfig {
  const isMeleeHybrid = !champion.isRanged && isHybridChampion(champion);
  const counterCtx = computeCounterTriangleContext(champion, evalTarget, evalThreat);
  const { keystoneId, keystoneStacks, runePage } =
    options.runeOverride ??
    defaultRuneTemplate(archetype, focus, isManaless, allRunes, isMeleeHybrid);

  const chosenIds: string[] = [];
  const chosenItems: Item[] = [];
  const chosenNames = new Set<string>();
  const usedGroups = new Set<string>();

  for (let slot = 0; slot < 5; slot++) {
    const evalLevel = slot === 0 ? 7 : slot === 1 ? 10 : slot === 2 ? 13 : 15;
    let bestItem: Item | null = null;
    let bestScore = -Infinity;

    const hasArmorPenShred = chosenItems.some(
      (it) => ARMOR_PEN_SHRED_IDS.has(it.id) || it.uniqueGroups.includes("last_whisper")
    );
    const available = corePool.filter(
      (cand) =>
        !chosenIds.includes(cand.id) &&
        !chosenNames.has(cand.name) &&
        !cand.uniqueGroups.some((g) => usedGroups.has(g)) &&
        !(hasArmorPenShred && ARMOR_PEN_SHRED_IDS.has(cand.id))
    );
    const preferDuskOverSunderer =
      (archetype === "APBruiser" ||
        isHybridChampion(champion) ||
        options.enforceBruiserFloors) &&
      evalTarget.maxHP < 3600 &&
      available.some((c) => c.id === "dusk_and_dawn");
    const stagedPool = available.filter(
      (cand) =>
        isCandidateAllowedAtSlot(cand, slot, archetype, focus) &&
        !hasSplitPenConflict(cand, archetype, chosenItems) &&
        !(preferDuskOverSunderer && cand.id === "divine_sunderer")
    );
    let basePool = stagedPool.length > 0 ? stagedPool : available;

    // Slot 1 must be a true 1st-item spike when available in the pool
    if (slot === 0) {
      const spikePool = basePool.filter((cand) => TRUE_SLOT_1_SPIKE_IDS.has(cand.id));
      if (spikePool.length > 0) {
        basePool = spikePool;
      }
    }

    // Fighters & Hybrid Bruisers: enforce +550 bonus HP and +25 Ability Haste floor by Item 3,
    // and at least 1 dedicated defensive/anti-burst item by Item 5 when facing Standard/Menacing threats.
    const isBruiserOrHybrid =
      options.enforceBruiserFloors ||
      archetype === "ADFighter" ||
      archetype === "APBruiser";
    if (isBruiserOrHybrid && slot === 2) {
      const curHP = chosenItems.reduce((s, it) => s + (it.stats.hp ?? 0), 0);
      const curAH = chosenItems.reduce((s, it) => s + (it.stats.abilityHaste ?? 0), 0);
      const needHP = curHP < 550;
      const needAH = curAH < 25;
      if (needHP || needAH) {
        const bothFloor = basePool.filter(
          (c) =>
            (!needHP || curHP + (c.stats.hp ?? 0) >= 550) &&
            (!needAH || curAH + (c.stats.abilityHaste ?? 0) >= 25)
        );
        if (bothFloor.length > 0) {
          basePool = bothFloor;
        } else {
          const partialFloor = basePool.filter(
            (c) =>
              (needHP && (c.stats.hp ?? 0) > 0) ||
              (needAH && (c.stats.abilityHaste ?? 0) > 0)
          );
          if (partialFloor.length > 0) {
            basePool = partialFloor;
          }
        }
      }
    }
    if (
      isBruiserOrHybrid &&
      slot === 4 &&
      evalThreat.incomingBurst >= 2000 &&
      !chosenItems.some((it) => DEDICATED_DEFENSIVE_IDS.has(it.id))
    ) {
      const defPool = basePool.filter((c) => DEDICATED_DEFENSIVE_IDS.has(c.id));
      if (defPool.length > 0) {
        basePool = defPool;
      }
    }

    const constrainedPool = options.slotConstraint
      ? basePool.filter((cand) =>
          options.slotConstraint!(cand, slot, chosenItems)
        )
      : basePool;
    const candidates = constrainedPool.length > 0 ? constrainedPool : basePool;

    for (const cand of candidates) {
      const candidateBuild: BuildConfig = {
        itemIds: [...chosenIds, cand.id],
        keystoneId,
        keystoneStacks,
        runePage,
      };
      const ev = evaluateBuild(
        champion,
        evalLevel,
        candidateBuild,
        allItems,
        allRunes,
        evalTarget,
        evalThreat
      );
      const score = options.customScorer
        ? options.customScorer(ev, slot)
        : scoreEvaluation(ev, archetype, focus, slot, counterCtx, champion, cand);
      if (score > bestScore) {
        bestScore = score;
        bestItem = cand;
      }
    }

    if (!bestItem) break;
    chosenIds.push(bestItem.id);
    chosenItems.push(bestItem);
    chosenNames.add(bestItem.name);
    for (const g of bestItem.uniqueGroups) usedGroups.add(g);
  }

  const bootFilterArch = options.bootFilterArchetype;
  const juggernautBootSafe = (b: Item) =>
    !(champion.subclass === "Juggernaut" && JUGGERNAUT_FORBIDDEN_BOOT_IDS.has(b.id));
  const filteredBoots = (
    bootFilterArch === "ALL"
      ? bootPool.filter(juggernautBootSafe)
      : bootPool.filter((b) =>
          isBootAllowedForArchetype(
            b,
            bootFilterArch ?? archetype,
            focus,
            champion
          )
        )
  ).filter((b) => !hasSplitPenConflict(b, archetype, chosenItems));

  const t3Filtered = filteredBoots.filter(isT3Boot);
  const t3All = bootPool.filter(
    (b) =>
      isT3Boot(b) &&
      juggernautBootSafe(b) &&
      !hasSplitPenConflict(b, archetype, chosenItems)
  );
  const bootCandidates =
    t3Filtered.length > 0
      ? t3Filtered
      : filteredBoots.length > 0
      ? filteredBoots
      : t3All.length > 0
      ? t3All
      : bootPool;

  const bootThreatBonus = (boot: Item): number => {
    let bonus = isT3Boot(boot) ? 100 : 0;
    if (boot.id === "chainlaced_crushers" && evalThreat.magicShare >= 0.55) bonus += 45;
    if (boot.id === "armored_advance" && evalThreat.magicShare <= 0.35) bonus += 45;
    if (boot.id === "immortal_treads" && (archetype === "ADFighter" || archetype === "APBruiser" || options.enforceBruiserFloors)) bonus += 30;
    if (boot.id === "spellslingers_shoes" && (archetype === "APMage" || archetype === "APBruiser")) bonus += 30;
    if (boot.id === "armorcrusher_boots" && archetype === "ADAssassin") bonus += 30;
    if (boot.id === "gunmetal_greaves" && archetype === "CritMarksman") bonus += 30;
    if (boot.id === "crimson_lucidity" && archetype === "Enchanter") bonus += 30;
    if (counterCtx.tenacityWeightMultiplier > 1 && (boot.stats.tenacity ?? 0) > 0) {
      bonus += 50 * (counterCtx.tenacityWeightMultiplier - 1);
    }
    return bonus;
  };

  let bestBoot: Item | null = null;
  let bestBootScore = -Infinity;
  for (const boot of bootCandidates) {
    if (chosenIds.includes(boot.id)) continue;
    const candidateBuild: BuildConfig = {
      itemIds: [...chosenIds, boot.id],
      keystoneId,
      keystoneStacks,
      runePage,
    };
    const ev = evaluateBuild(
      champion,
      15,
      candidateBuild,
      allItems,
      allRunes,
      evalTarget,
      evalThreat
    );
    const baseScore = options.customScorer
      ? options.customScorer(ev, 5)
      : scoreEvaluation(ev, archetype, focus, 5, counterCtx, champion, boot);
    const score = baseScore + bootThreatBonus(boot);
    if (Number.isFinite(score) && score > bestBootScore) {
      bestBootScore = score;
      bestBoot = boot;
    }
  }

  if (!bestBoot && bootPool.length > 0) {
    for (const boot of bootPool) {
      if (chosenIds.includes(boot.id)) continue;
      const candidateBuild: BuildConfig = {
        itemIds: [...chosenIds, boot.id],
        keystoneId,
        keystoneStacks,
        runePage,
      };
      const ev = evaluateBuild(
        champion,
        15,
        candidateBuild,
        allItems,
        allRunes,
        evalTarget,
        evalThreat
      );
      const baseScore = options.customScorer
        ? options.customScorer(ev, 5)
        : scoreEvaluation(ev, archetype, focus, 5);
      const t3Bonus = boot.name.includes("(T3)") ? 5 : 0;
      const score = baseScore + t3Bonus;
      if (!bestBoot || (Number.isFinite(score) && score > bestBootScore)) {
        bestBootScore = Number.isFinite(score) ? score : bestBootScore;
        bestBoot = boot;
      }
    }
    if (!bestBoot) {
      bestBoot = bootPool.find((b) => !chosenIds.includes(b.id)) ?? bootPool[0];
    }
  }

  if (bestBoot) {
    chosenIds.push(bestBoot.id);
  }

  return {
    itemIds: chosenIds,
    keystoneId,
    keystoneStacks,
    runePage,
  };
}

function getVariantSpecs(
  champion: Champion,
  archetype: ChampionArchetype,
  target: TargetDummy,
  threat: ThreatProfile
): Array<{
  id: string;
  label: string;
  focus: "Standard" | "Anti-Tank" | "Survivability";
  description: string;
  evalTarget: TargetDummy;
}> {
  if (archetype === "Enchanter") {
    return [
      {
        id: `${champion.id}_starter_standard`,
        label: "Enchanter Core (Heal/Shield & Buffs)",
        focus: "Standard",
        description: "Maximizes Ally Heal/Shield Output, Haste & Team Impact in Slots 1–3.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_antitank`,
        label: "Peel & Anti-Tank Utility",
        focus: "Anti-Tank",
        description: "Prioritizes Imperial Mandate, Anti-Heal & team amplification vs tanks.",
        evalTarget: TANK_DUMMY,
      },
      {
        id: `${champion.id}_starter_survival`,
        label: "Anti-Burst / Team Protection",
        focus: "Survivability",
        description: `Balances ally shields & burst survival (${Math.round(threat.magicShare * 100)}% Magic, ${threat.incomingBurst} Burst).`,
        evalTarget: target,
      },
    ];
  }

  if (archetype === "VanguardTank") {
    return [
      {
        id: `${champion.id}_starter_standard`,
        label: "Vanguard Core (Frontline & Peel)",
        focus: "Standard",
        description: "Balances Threat-Weighted EHP, CC/Peel Uptime & Team Impact.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_antitank`,
        label: "Anti-Carry / Shred Tank",
        focus: "Anti-Tank",
        description: "Optimizes AS slow, Abyssal shred, Anti-Heal & peel utility vs tanks.",
        evalTarget: TANK_DUMMY,
      },
      {
        id: `${champion.id}_starter_survival`,
        label: "Max EHP & Tenacity Wall",
        focus: "Survivability",
        description: `Maximizes frontline EHP & Tenacity vs ${Math.round(threat.magicShare * 100)}% Magic / ${threat.incomingBurst} Burst.`,
        evalTarget: target,
      },
    ];
  }

  return [
    {
      id: `${champion.id}_starter_standard`,
      label: "Core Impact (Balanced 1–3 Spike)",
      focus: "Standard",
      description: `Stage-aware 1–3 item core + full build vs target (${target.armor} AR / ${target.mr} MR).`,
      evalTarget: target,
    },
    {
      id: `${champion.id}_starter_antitank`,
      label: "Anti-Tank / Shred",
      focus: "Anti-Tank",
      description: "Optimizes penetration, shred & % HP damage vs 210 AR / 110 MR Tank.",
      evalTarget: TANK_DUMMY,
    },
    {
      id: `${champion.id}_starter_survival`,
      label: "Survivability & Team Impact",
      focus: "Survivability",
      description: `Balances output with EHP & Team Impact (${Math.round(threat.magicShare * 100)}% Magic, ${threat.incomingBurst} Burst).`,
      evalTarget: target,
    },
  ];
}

export function generateStarterBuilds(
  champion: Champion,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile
): GeneratedStarterBuild[] {
  const archetype = inferChampionArchetype(champion);
  const isManaless =
    champion.stats.mana.base <= 100 && champion.stats.mana.perLevel === 0;

  const englishPool = items.filter((it) => {
    if (it.englishVerified === false) return false;
    if (isManaless && ((it.stats.mana ?? 0) > 0 || it.uniqueGroups.includes("tear"))) {
      return false;
    }
    return true;
  });

  const bootPool = englishPool.filter(isBootItem);
  const nonBootPool = englishPool.filter((it) => !isBootItem(it));
  const specs = getVariantSpecs(champion, archetype, target, threat);

  return specs.map((spec) => {
    const filteredCore = nonBootPool.filter((it) =>
      isItemAllowedForArchetype(it, champion, archetype, spec.focus)
    );
    const corePool = filteredCore.length >= 5 ? filteredCore : nonBootPool;

    const build = optimizeSingleBuild(
      champion,
      archetype,
      spec.focus,
      corePool,
      bootPool,
      items,
      runes,
      spec.evalTarget,
      threat,
      isManaless
    );

    const evaluation = evaluateBuild(
      champion,
      15,
      build,
      items,
      runes,
      target,
      threat
    );

    return {
      id: spec.id,
      label: spec.label,
      focus: spec.focus,
      archetype,
      description: spec.description,
      build,
      evaluation,
    };
  });
}

function isAdItem(it: Item): boolean {
  return (
    (it.stats.ad ?? 0) > 0 ||
    it.id === "terminus" ||
    (it.conversions ?? []).some((c) => c.to === "ad")
  );
}

function isPureApItem(it: Item): boolean {
  return (it.stats.ap ?? 0) > 0 && (it.stats.ad ?? 0) === 0;
}

function isPureAdItem(it: Item): boolean {
  return (it.stats.ad ?? 0) > 0 && (it.stats.ap ?? 0) === 0;
}

function resolveRuneOverride(
  allRunes: Rune[],
  preferredKeystone: string,
  fallbackKeystone: string,
  runePage: RunePage
): { keystoneId: string; keystoneStacks: number; runePage: RunePage } {
  const runeIds = new Set(allRunes.map((r) => r.id));
  const pick = (a: string, b: string) => (runeIds.has(a) ? a : b);
  const keystoneId = runeIds.has(preferredKeystone)
    ? preferredKeystone
    : runeIds.has(fallbackKeystone)
    ? fallbackKeystone
    : allRunes.find((r) => r.slot === "keystone")?.id ?? "none";
  const keystoneObj = allRunes.find((r) => r.id === keystoneId);
  return {
    keystoneId,
    keystoneStacks: keystoneObj?.maxStacks ?? 0,
    runePage: {
      ...runePage,
      primaryRow1: pick(runePage.primaryRow1, runePage.primaryRow1),
    },
  };
}

export function generateHybridComparison(
  champion: Champion,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile
): HybridThreeWayComparison | null {
  if (!isHybridChampion(champion)) return null;

  const archetype = inferChampionArchetype(champion);
  const isManaless =
    champion.stats.mana.base <= 100 && champion.stats.mana.perLevel === 0;
  const runeIds = new Set(runes.map((r) => r.id));
  const pickRune = (preferred: string, fallback: string) =>
    runeIds.has(preferred) ? preferred : fallback;

  const englishPool = items.filter((it) => {
    if (it.englishVerified === false || it.category === "Untranslated CN") {
      return false;
    }
    if (it.meleePreferred && champion.isRanged) return false;
    if (!champion.isRanged && PURE_LETHALITY_IDS.has(it.id)) return false;
    if (ENCHANTER_SUPPORT_IDS.has(it.id)) return false;
    if (isManaless && ((it.stats.mana ?? 0) > 0 || it.uniqueGroups.includes("tear"))) {
      return false;
    }
    if (champion.subclass === "Juggernaut") {
      if (JUGGERNAUT_FORBIDDEN_ITEM_IDS.has(it.id)) return false;
      if (JUGGERNAUT_FORBIDDEN_BOOT_IDS.has(it.id)) return false;
      if (it.category === "Crit / Marksman" || it.category === "Lethality") return false;
    } else if (
      champion.subclass === "Skirmisher" &&
      !CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase()) &&
      CRIT_DUELIST_ITEM_IDS.has(it.id)
    ) {
      return false;
    }
    return true;
  });

  const allBoots = englishPool.filter(isBootItem);
  const nonBootPool = englishPool.filter((it) => !isBootItem(it));

  const adPool = nonBootPool.filter((it) => {
    const cat = it.category ?? "";
    const roleCat =
      cat === "AD / Fighter" ||
      cat === "Crit / Marksman" ||
      cat === "Lethality" ||
      cat === "Tank / Survival";
    return roleCat && !isPureApItem(it);
  });
  const adBoots = allBoots.filter((b) =>
    isBootAllowedForArchetype(
      b,
      champion.isRanged ? "CritMarksman" : "ADFighter",
      "Standard",
      champion
    )
  );
  const adRunes = resolveRuneOverride(
    runes,
    champion.isRanged ? "lethal_tempo" : "conqueror",
    champion.isRanged ? "conqueror" : "lethal_tempo",
    {
      primaryTree: "Precision",
      primaryRow1: pickRune("brutal", "triumph"),
      primaryRow2: pickRune("last_stand", "cut_down"),
      primaryRow3: pickRune("legend_haste", "legend_alacrity"),
      secondaryTree: "Resolve",
      secondaryRune: pickRune("overgrowth", "bone_plating"),
    }
  );
  const adConfig = optimizeSingleBuild(
    champion,
    archetype,
    "Standard",
    adPool.length >= 4 ? adPool : nonBootPool,
    adBoots.length > 0 ? adBoots : allBoots,
    items,
    runes,
    target,
    threat,
    isManaless,
    {
      runeOverride: adRunes,
      bootFilterArchetype: champion.isRanged ? "CritMarksman" : "ADFighter",
      customScorer: (ev) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2200, 0.45) +
        ev.stats.abilityHaste * 10 +
        (ev.survivesBurst ? 250 : 0),
      slotConstraint: (cand, slot, chosen) => {
        if (cand.id === "amaranths_twinguard" && slot < 2) return false;
        const adCount = chosen.filter(isAdItem).length;
        if (slot <= 2 && 2 - adCount >= 3 - slot) {
          return isAdItem(cand);
        }
        return true;
      },
    }
  );
  const adEval = evaluateBuild(champion, 15, adConfig, items, runes, target, threat);

  const apPool = nonBootPool.filter((it) => {
    const cat = it.category ?? "";
    return (cat === "AP / Mage" || cat === "Tank / Survival") && !isPureAdItem(it);
  });
  const apBoots = allBoots.filter((b) =>
    isBootAllowedForArchetype(b, "APMage", "Standard", champion)
  );
  const apRunes = resolveRuneOverride(
    runes,
    champion.isRanged ? "first_strike" : "conqueror",
    champion.isRanged ? "conqueror" : "first_strike",
    {
      primaryTree: "Precision",
      primaryRow1: pickRune("battle_zeal", "brutal"),
      primaryRow2: pickRune("cut_down", "last_stand"),
      primaryRow3: pickRune("legend_haste", "legend_bloodline"),
      secondaryTree: "Resolve",
      secondaryRune: pickRune("overgrowth", "unshakeable"),
    }
  );
  const apConfig = optimizeSingleBuild(
    champion,
    archetype,
    "Standard",
    apPool.length >= 4 ? apPool : nonBootPool,
    apBoots.length > 0 ? apBoots : allBoots,
    items,
    runes,
    target,
    threat,
    isManaless,
    {
      runeOverride: apRunes,
      bootFilterArchetype: "APMage",
      customScorer: (ev) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2200, 0.45) +
        ev.stats.abilityHaste * 10 +
        (ev.survivesBurst ? 250 : 0),
      slotConstraint: (cand, slot, chosen) => {
        if (cand.id === "amaranths_twinguard" && slot < 2) return false;
        const apCount = chosen.filter((it) => (it.stats.ap ?? 0) > 0).length;
        if (slot <= 2 && 2 - apCount >= 3 - slot) {
          return (cand.stats.ap ?? 0) > 0;
        }
        return true;
      },
    }
  );
  const apEval = evaluateBuild(champion, 15, apConfig, items, runes, target, threat);

  const hybridPool = nonBootPool.filter((it) => {
    const cat = it.category ?? "";
    return cat === "AD / Fighter" || cat === "AP / Mage" || cat === "Tank / Survival";
  });
  const hybridRunes = resolveRuneOverride(runes, "conqueror", "empowerment", {
    primaryTree: "Precision",
    primaryRow1: pickRune("battle_zeal", "brutal"),
    primaryRow2: pickRune("last_stand", "cut_down"),
    primaryRow3: pickRune("legend_haste", "legend_alacrity"),
    secondaryTree: "Resolve",
    secondaryRune: pickRune("overgrowth", "bone_plating"),
  });
  const hasApCore = (it: Item) => (it.stats.ap ?? 0) >= 40;
  const hasAdCore = (it: Item) =>
    (it.stats.ad ?? 0) >= 20 || it.id === "terminus";
  const hybridConfig = optimizeSingleBuild(
    champion,
    archetype,
    "Standard",
    hybridPool.length >= 4 ? hybridPool : nonBootPool,
    allBoots,
    items,
    runes,
    target,
    threat,
    isManaless,
    {
      runeOverride: hybridRunes,
      bootFilterArchetype: "ALL",
      enforceBruiserFloors: !champion.isRanged,
      customScorer: (ev) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2400, 0.55) +
        ev.stats.abilityHaste * 12 +
        ev.teamImpactScore * 5,
      slotConstraint: (cand, slot, chosen) => {
        if (cand.id === "amaranths_twinguard" && slot < 2) return false;
        const apMet = chosen.some(hasApCore);
        const adMet = chosen.some(hasAdCore);
        if (slot === 2 && !apMet && !adMet) {
          return hasApCore(cand) || hasAdCore(cand);
        }
        if (slot === 3) {
          if (!apMet) return hasApCore(cand);
          if (!adMet) return hasAdCore(cand);
        }
        return true;
      },
    }
  );
  const hybridEval = evaluateBuild(
    champion,
    15,
    hybridConfig,
    items,
    runes,
    target,
    threat
  );

  return {
    adBuild: {
      id: `${champion.id}_hybrid_cmp_ad`,
      label: "Optimal AD Build",
      focus: "Standard",
      archetype,
      description:
        "Physical / On-Hit AD items maximizing sustained auto DPS & bruiser durability.",
      build: adConfig,
      evaluation: adEval,
    },
    apBuild: {
      id: `${champion.id}_hybrid_cmp_ap`,
      label: "Optimal AP Build",
      focus: "Standard",
      archetype,
      description:
        "AP items scaling abilities, on-hit lightning & passive conversion ratios.",
      build: apConfig,
      evaluation: apEval,
    },
    hybridBuild: {
      id: `${champion.id}_hybrid_cmp_mix`,
      label: "Optimal Hybrid Build",
      focus: "Standard",
      archetype,
      description:
        "Blends AP + AD/On-Hit core items in Slots 1–4 for balanced burst, DPS & EHP.",
      build: hybridConfig,
      evaluation: hybridEval,
    },
  };
}
