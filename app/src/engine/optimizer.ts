import { getCombatSubclass } from "./taxonomy";
import {
  analyzeChampionKit,
  computeCounterTriangleContext,
  computeSlotWPAAnalysis,
  evaluateBuild,
  inferChampionArchetype,
  isHybridChampion,
  getLaneScenarioCode,
  selectLaneBootId,
  type CounterTriangleContext,
} from "./calculator";
import type {
  BuildConfig,
  BuildExplanation,
  Champion,
  ChampionArchetype,
  ChampionKitAnalysis,
  EvaluationResult,
  FlexPivot,
  Item,
  Rune,
  RunePage,
  SlotCandidateWPA,
  SlotUpgradeSuggestion,
  TargetDummy,
  ThreatProfile,
  DraftRole,
  MatchupAdvantage,
  UserBuildAnalysis,
} from "./types";
import type { CalibrationProfile } from "./matchLog";

export type StrategyFocus = "Standard" | "Burst" | "SustainedDPS" | "Survivability";

export interface GeneratedStarterBuild {
  id: string;
  label: string;
  focus: StrategyFocus;
  archetype: ChampionArchetype;
  description: string;
  build: BuildConfig;
  evaluation: EvaluationResult;
  flexPivots: FlexPivot[];
  explanation?: BuildExplanation;
}

export interface HybridThreeWayComparison {
  adBuild: GeneratedStarterBuild;
  apBuild: GeneratedStarterBuild;
  hybridBuild: GeneratedStarterBuild;
}

const ENCHANTER_SUPPORT_IDS = new Set([
  "ardent_censer",
  "staff_of_flowing_waters",
  "harmonic_echo",
  "echoes_of_helia",
  "diadem_of_songs",
  "whispering_circlet",
]);

const SUPPORT_CHAMPION_IDS = new Set([
  "alistar", "leona", "braum", "thresh", "blitzcrank", "nautilus", "rakan", "rell",
  "senna", "pyke", "bard", "yuumi", "lulu", "soraka", "nami", "sona", "karma",
  "janna", "milio", "zyra", "lux",
]);

const BULWARK_SUPPORT_IDS = new Set([
  "alistar", "leona", "braum", "thresh", "blitzcrank", "nautilus", "rakan", "rell",
]);

const BLACK_MIST_SUPPORT_IDS = new Set(["zyra", "lux", "senna", "pyke"]);

// Kit-aware mixed-scaling candidates. They stay in the normal four-strategy
// pool; the optimizer decides whether their AD, AP, on-hit, or durability value
// beats a single-stat item for the current kit and threat profile.
const KIT_HYBRID_ITEM_IDS = new Set([
  "dusk_and_dawn",
  "riftmaker",
  "terminus",
  "nashors_tooth",
  "blade_of_the_ruined_king",
  "trinity_force",
]);
const NASHORS_HYBRID_IDS = new Set([
  "jax", "volibear", "kai_sa", "kaisa", "kayle", "katarina", "varus", "corki", "shyvana", "ezreal",
]);

function isKitHybridCandidate(champion: Champion, item: Item): boolean {
  return KIT_HYBRID_ITEM_IDS.has(item.id) &&
    (item.id !== "nashors_tooth" || NASHORS_HYBRID_IDS.has(champion.id.toLowerCase()));
}

function isSupportChampion(champion: Champion, archetype: ChampionArchetype): boolean {
  return (
    archetype === "Enchanter" ||
    champion.championClass === "Controller" ||
    SUPPORT_CHAMPION_IDS.has(champion.id.toLowerCase())
  );
}

function supportQuestItemId(
  champion: Champion,
  archetype: ChampionArchetype,
  role?: DraftRole
): string | null {
  if (role && role !== "Support") return null;
  if (!isSupportChampion(champion, archetype) && role !== "Support") return null;
  const cid = champion.id.toLowerCase();
  if (BLACK_MIST_SUPPORT_IDS.has(cid)) return "black_mist_scythe";
  if (BULWARK_SUPPORT_IDS.has(cid) || champion.subclass === "Vanguard" || champion.subclass === "Warden") {
    return "bulwark_of_the_mountain";
  }
  return "talisman_of_ascension";
}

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
  "terminus",
  "infinity_edge",
  "amaranths_twinguard",
  "warmogs_armor",
]);

const TRUE_SLOT_1_SPIKE_IDS = new Set([
  "trinity_force",
  "divine_sunderer",
  "iceborn_gauntlet",
  "eclipse",
  "dusk_and_dawn",
  "sundered_sky",
  "black_cleaver",
  "blade_of_the_ruined_king",
  "deaths_dance",
  "steraks_gage",
  "guinsoos_rageblade",
  "atma_reckoning",
  "blade_of_the_ruined_king",
  "ludens_echo",
  "rod_of_ages",
  "riftmaker",
  "lich_bane",
  "heartsteel",
  "sunfire_aegis",
  "hollow_radiance",
  "liandrys_torment",
  "blackfire_torch",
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

const AP_DEFENSIVE_RESISTS_IDS = new Set([
  "amaranths_twinguard",
  "rylais_crystal_scepter",
  "crystalline_reflector",
  "banshees_veil",
  "zhonyas_hourglass",
]);

const AP_BATTLEMAGE_ICEBORN_BLOCKED_IDS = new Set([
  "lillia",
  "swain",
  "brand",
  "rumble",
  "zyra",
  "morgana",
  "aurelion_sol",
  "aurelionsol",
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

const PURE_PCT_PEN_IDS = new Set([
  "terminus",
  "lord_dominiks_regards",
  "mortal_reminder",
  "seryldas_grudge",
  "void_staff",
  "cryptbloom",
]);

const SHEEN_CORE_IDS = new Set([
  "dusk_and_dawn",
  "trinity_force",
  "divine_sunderer",
  "iceborn_gauntlet",
]);

const BRUISER_SLOT_1_2_CORE_IDS = new Set([
  "dusk_and_dawn",
  "trinity_force",
  "divine_sunderer",
  "iceborn_gauntlet",
  "riftmaker",
  "eclipse",
  "sundered_sky",
  "black_cleaver",
]);

const BRUISER_SKIRMISHER_WARDEN_IDS = new Set([
  "volibear",
  "jax",
  "irelia",
  "ksante",
  "camille",
  "renekton",
  "nasus",
  "garen",
  "darius",
  "sett",
  "wukong",
  "vi",
  "warwick",
  "shyvana",
  "fiora",
  "riven",
]);

const PURE_TANK_ARMOR_IDS = new Set([
  "iceborn_gauntlet",
  "thornmail",
  "randuins_omen",
  "frozen_heart",
  "sunfire_aegis",
  "hollow_radiance",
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

const DEFENSIVE_BOOT_IDS = new Set([
  "chainlaced_crushers",
  "mercurys_treads",
  "armored_advance",
  "plated_steelcaps",
]);

const MELEE_BRUISER_SUBCLASSES = new Set([
  "Juggernaut",
  "Diver",
  "Warden",
  "Vanguard",
]);

const MELEE_BRUISER_SKIRMISHER_IDS = new Set([
  "jax",
  "volibear",
  "irelia",
  "renekton",
  "darius",
  "garen",
  "sett",
  "camille",
  "aatrox",
  "ksante",
  "k_sante",
  "warwick",
  "shyvana",
  "mordekaiser",
  "fiora",
  "riven",
  "gwen",
  "viego",
  "lillia",
]);

const MELEE_BRUISER_SNOWBALL_BOOT_IDS = new Set([
  "immortal_treads",
  "armorcrusher_boots",
  "spellslingers_shoes",
  "crimson_lucidity",
]);

function isSnowballBootMode(focus: StrategyFocus | string): boolean {
  return focus === "Burst" || focus === "SustainedDPS" || focus === "DPS";
}

function isMeleeBruiserFighterOrTank(
  archetype: ChampionArchetype | "ALL",
  champion?: Champion
): boolean {
  if (champion?.isRanged) return false;
  const cid = champion?.id.toLowerCase() ?? "";
  if (
    archetype === "CritMarksman" ||
    CRIT_SKIRMISHER_IDS.has(cid) ||
    cid === "master_yi" ||
    (champion && isAdArtilleryCaster(champion))
  ) {
    return false;
  }
  if (
    archetype === "ADFighter" ||
    archetype === "APBruiser" ||
    archetype === "VanguardTank"
  ) {
    return true;
  }
  const sub = champion?.subclass;
  if (
    (sub && (MELEE_BRUISER_SUBCLASSES.has(sub) || sub === "Skirmisher")) ||
    MELEE_BRUISER_SKIRMISHER_IDS.has(cid)
  ) {
    return true;
  }
  return false;
}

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
  "dusk_and_dawn",
  "riftmaker",
]);

const CRIT_SKIRMISHER_IDS = new Set([
  "yasuo",
  "yone",
  "tryndamere",
  "nilah",
]);

const BURST_MAGE_PRIORITY_IDS = new Set([
  "ludens_echo",
  "malignance",
  "infinity_orb",
  "horizon_focus",
  "rabadons_deathcap",
  "void_staff",
]);

const MELEE_AP_ASSASSIN_IDS = new Set([
  "akali",
  "katarina",
  "evelynn",
  "fizz",
  "ekko",
  "kassadin",
]);

const AP_ASSASSIN_COSMIC_BLOCKED_IDS = new Set([
  "akali",
  "katarina",
  "evelynn",
]);

const AP_ASSASSIN_LICH_BANE_IDS = new Set([
  "evelynn",
  "fizz",
  "ekko",
  "akali",
]);

const AP_ASSASSIN_RIFTMAKER_IDS = new Set([
  "akali",
  "katarina",
]);

const AP_ASSASSIN_PRIORITY_IDS = new Set([
  "infinity_orb",
  "lich_bane",
  "rabadons_deathcap",
  "void_staff",
]);

const WAVE2_DOUBLE_CRIT_IDS = new Set([
  "infinity_edge",
  "immortal_shieldbow",
  "bloodthirster",
  "mortal_reminder",
  "solari_chargeblade",
  "phantom_dancer",
  "stormrazor",
  "runaans_hurricane",
  "rapid_firecannon",
]);

const WAVE2_DOUBLE_CRIT_SURVIVAL_IDS = new Set([
  "deaths_dance",
  "guardian_angel",
  "wits_end",
  "maw_of_malmortius",
]);

const KAYN_RHAAST_CORE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "sundered_sky",
  "deaths_dance",
  "steraks_gage",
]);

const KAYN_SHADOW_CORE_IDS = new Set([
  "youmuus_ghostblade",
  "opportunity",
  "seryldas_grudge",
  "edge_of_night",
  "guardian_angel",
]);

const WAVE2_AD_ASSASSIN_CORE_IDS = new Set([
  "youmuus_ghostblade",
  "duskblade_of_draktharr",
  "opportunity",
  "seryldas_grudge",
  "edge_of_night",
  "guardian_angel",
]);

const WAVE2_SUSTAINED_AP_IDS = new Set(["gwen", "lillia", "diana"]);

function isApBurstAssassin(
  champion?: Champion,
  kit?: ChampionKitAnalysis
): boolean {
  if (!champion) return false;
  const cid = champion.id.toLowerCase();
  if (MELEE_AP_ASSASSIN_IDS.has(cid) || cid === "leblanc") return true;
  const resolvedKit = kit ?? analyzeChampionKit(champion);
  return resolvedKit.playstyleTag === "AP Burst Assassin";
}

const ON_HIT_MARKSMAN_IDS = new Set([
  "kaisa",
  "kai_sa",
  "vayne",
  "varus",
  "kalista",
  "kog_maw",
  "kogmaw",
  "zeri",
  "akshan",
]);

const PURE_CRIT_BLOCKED_ONHIT_IDS = new Set([
  "guinsoos_rageblade",
  "wits_end",
  "nashors_tooth",
  "terminus",
]);

const PURE_CRIT_BORK_ALLOWED_IDS = new Set([
  "ashe",
  "twitch",
  "lucian",
]);

const PURE_CRIT_ANCHOR_PRIORITY_IDS = new Set([
  "infinity_edge",
  "bloodthirster",
  "the_collector",
  "stormrazor",
  "phantom_dancer",
  "runaans_hurricane",
  "lord_dominiks_regards",
  "mortal_reminder",
  "rapid_firecannon",
  "immortal_shieldbow",
  "yun_tal_wildarrows",
  "fiendhunter_bolts",
  "hexoptics_c44",
]);

const ON_HIT_MARKSMAN_CORE_IDS = new Set([
  "blade_of_the_ruined_king",
  "terminus",
  "guinsoos_rageblade",
  "wits_end",
  "nashors_tooth",
  "runaans_hurricane",
  "kraken_slayer",
]);

const GALIO_MR_AP_TANK_PRIORITY_IDS = new Set([
  "hollow_radiance",
  "abyssal_mask",
  "amaranths_twinguard",
  "force_of_nature",
  "rod_of_ages",
  "riftmaker",
  "gargoyle_stoneplate",
  "chainlaced_crushers",
]);

const GALIO_PURE_ARMOR_PENALTY_IDS = new Set([
  "frozen_heart",
  "randuins_omen",
  "dead_mans_plate",
]);

const SYLAS_PRIORITY_IDS = new Set([
  "lich_bane",
  "dusk_and_dawn",
  "riftmaker",
  "rabadons_deathcap",
  "cosmic_drive",
  "void_staff",
  "zhonyas_hourglass",
  "amaranths_twinguard",
]);

const MARKSMAN_AUTO_PRIORITY_IDS = new Set([
  "runaans_hurricane",
  "phantom_dancer",
  "bloodthirster",
  "infinity_edge",
  "terminus",
  "guinsoos_rageblade",
  "blade_of_the_ruined_king",
  "stormrazor",
  "rapid_firecannon",
  "mortal_reminder",
  "lord_dominiks_regards",
  "immortal_shieldbow",
  "kraken_slayer",
  "hexoptics_c44",
  "yun_tal_wildarrows",
  "fiendhunter_bolts",
  "the_collector",
]);

const MARKSMAN_AUTO_BRUISER_PENALTY_IDS = new Set([
  "trinity_force",
  "divine_sunderer",
  "sundered_sky",
  "eclipse",
  "stridebreaker",
  "goredrinker",
  "hullbreaker",
  "overlords_bloodmail",
  "titanic_hydra",
  "experimental_hexplate",
  "youmuus_ghostblade",
  "duskblade_of_draktharr",
  "serpents_fang",
  "edge_of_night",
  "hubris",
]);

const DOUBLE_CRIT_PRIORITY_IDS = new Set([
  "blade_of_the_ruined_king",
  "immortal_shieldbow",
  "bloodthirster",
  "infinity_edge",
  "deaths_dance",
  "wits_end",
]);

function isDoubleCritChampion(champion: Champion): boolean {
  const cid = champion.id.toLowerCase();
  return (
    cid === "yasuo" ||
    cid === "yone" ||
    Boolean(champion.passive?.mechanics?.doubleCritChance)
  );
}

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

const RESIST_DAMAGE_ITEM_IDS = new Set([
  "iceborn_gauntlet",
  "amaranths_twinguard",
  "dawnshroud",
  "thornmail",
  "abyssal_mask",
  "sunfire_aegis",
  "hollow_radiance",
]);

const BURN_DOT_PRIORITY_CHAMPION_IDS = new Set([
  "brand",
  "mordekaiser",
  "lillia",
  "rumble",
  "swain",
  "singed",
  "teemo",
  "amumu",
]);

const IMMOLATE_TANK_IDS = new Set([
  "amumu",
  "ornn",
  "sion",
  "shen",
]);

const MANA_BURN_ITEM_IDS = new Set([
  "blackfire_torch",
  "malignance",
]);

const MANALESS_CHAMPION_IDS = new Set([
  "mordekaiser",
  "rumble",
  "garen",
  "katarina",
  "akali",
  "zed",
  "shen",
  "kennen",
  "yasuo",
  "yone",
  "riven",
  "renekton",
  "aatrox",
  "vladimir",
  "dr_mundo",
  "drmundo",
  "shyvana",
  "sett",
  "viego",
  "ambessa",
  "gnar",
  "lee_sin",
  "leesin",
  "rengar",
  "tryndamere",
]);

function isManalessChampion(champion: Champion): boolean {
  return (
    (champion.stats.mana.base <= 100 && champion.stats.mana.perLevel === 0) ||
    MANALESS_CHAMPION_IDS.has(champion.id.toLowerCase())
  );
}

const ZERO_RESIST_PURE_HP_IDS = new Set([
  "warmogs_armor",
  "heartsteel",
]);

const RESIST_HASTE_TANK_PRIORITY_IDS = new Set([
  "iceborn_gauntlet",
  "unending_despair",
  "amaranths_twinguard",
  "thornmail",
  "randuins_omen",
  "kaenic_rookern",
  "force_of_nature",
]);

const SPELL_WEAVING_CRIT_PRIORITY_IDS = new Set([
  "trinity_force",
  "essence_reaver",
  "muramana",
  "seryldas_grudge",
  "lord_dominiks_regards",
  "spear_of_shojin",
  "infinity_edge",
  "the_collector",
  "mortal_reminder",
  "lord_dominiks_regards",
  "bloodthirster",
]);

const SMOLDER_FORBIDDEN_ITEM_IDS = new Set([
  "blade_of_the_ruined_king",
  "black_cleaver",
  "guinsoos_rageblade",
  "wits_end",
  "nashors_tooth",
  "runaans_hurricane",
  "phantom_dancer",
  "fiendhunter_bolts",
]);

const SPELL_WEAVING_CRIT_CASTER_IDS = new Set([
  "smolder",
  "ezreal",
  "jhin",
  "lucian",
  "corki",
]);

const WAVE3_ON_HIT_CORE_IDS = new Set([
  "blade_of_the_ruined_king",
  "terminus",
  "runaans_hurricane",
  "guinsoos_rageblade",
  "wits_end",
  "riftmaker",
]);

const WAVE3_CRIT_CORE_IDS = new Set([
  "infinity_edge",
  "bloodthirster",
  "mortal_reminder",
  "lord_dominiks_regards",
  "runaans_hurricane",
  "rapid_firecannon",
  "essence_reaver",
  "the_collector",
]);

const WAVE4_BURN_ZONE_IDS = new Set([
  "zyra", "brand", "morgana", "rumble", "aurelion_sol", "heimerdinger",
]);
const WAVE4_BATTLEMAGE_IDS = new Set([
  "vladimir", "swain", "ryze", "sylas", "lissandra",
]);
const WAVE4_BURST_MAGE_IDS = new Set([
  "orianna", "viktor", "syndra", "ahri", "vex", "zoe", "lux", "annie",
  "veigar", "ziggs", "velkoz", "aurora", "hwei", "mel", "norra",
]);
const WAVE4_BURN_CORE_IDS = new Set([
  "blackfire_torch", "liandrys_torment", "rylais_crystal_scepter",
  "rabadons_deathcap", "void_staff",
]);
const WAVE4_BATTLEMAGE_CORE_IDS = new Set([
  "riftmaker", "rod_of_ages", "cosmic_drive", "lich_bane", "rabadons_deathcap",
  "void_staff", "bloodletters_curse", "spirit_visage",
]);
const WAVE4_BURST_CORE_IDS = new Set([
  "ludens_echo", "malignance", "infinity_orb", "rabadons_deathcap", "void_staff",
  "spellslingers_shoes",
]);
const WAVE5_TANK_CORE_IDS = new Set([
  "heartsteel", "sunfire_aegis", "iceborn_gauntlet", "amaranths_twinguard",
  "unending_despair", "thornmail", "randuins_omen", "kaenic_rookern", "force_of_nature",
]);
const WAVE5_SUPPORT_CORE_IDS = new Set([
  "zekes_convergence", "protectors_vow", "thornmail", "amaranths_twinguard",
]);
const WAVE6_ENCHANTER_CORE_IDS = new Set([
  "harmonic_echo", "ardent_censer", "staff_of_flowing_waters", "redemption",
  "imperial_mandate", "echoes_of_helia",
]);
const WAVE6_ENCHANTER_IDS = new Set([
  "yuumi", "lulu", "soraka", "nami", "sona", "karma", "janna", "milio", "seraphine",
]);
const WAVE5_TANK_SUPPORT_IDS = new Set([
  "alistar", "leona", "braum", "thresh", "blitzcrank", "nautilus", "rell", "rakan",
]);

const AD_COMBO_CASTER_DIVER_IDS = new Set([
  "renekton",
  "aatrox",
  "riven",
  "pantheon",
  "ambessa",
  "kayn_rhaast",
]);

const WAVE1_DRAIN_BRUISER_IDS = new Set([
  "aatrox", "renekton", "olaf", "warwick", "ambessa", "riven",
]);
const WAVE1_HYBRID_DIVER_IDS = new Set(["jax", "volibear", "camille", "irelia"]);
const WAVE1_ON_HIT_BRUISER_IDS = new Set(["gnar", "shyvana", "xin_zhao"]);
const WAVE1_GRASP_IDS = new Set(["darius", "sett", "garen", "urgot"]);
const WAVE1_ARMOR_PEN_CORE_IDS = new Set(["seryldas_grudge", "black_cleaver"]);
const WAVE1_SURVIVABILITY_IDS = new Set([
  "sundered_sky", "deaths_dance", "steraks_gage", "maw_of_malmortius",
]);

const RESIST_SCALING_WARDEN_IDS = new Set([
  "ksante",
  "k_sante",
  "ornn",
  "rammus",
  "malphite",
]);

const AP_ONLY_PEN_IDS = new Set([
  "void_staff",
  "cryptbloom",
  "bloodletters_curse",
  "spellslingers_shoes",
]);

const AD_ARTILLERY_FORBIDDEN_ITEM_IDS = new Set([
  "warmogs_armor",
  "gargoyle_stoneplate",
  "force_of_nature",
  "iceborn_gauntlet",
  "amaranths_twinguard",
  "blade_of_the_ruined_king",
  "divine_sunderer",
  "trinity_force",
  "dusk_and_dawn",
  "heartsteel",
  "sunfire_aegis",
  "thornmail",
  "randuins_omen",
  "frozen_heart",
  "abyssal_mask",
  "kaenic_rookern",
  "spirit_visage",
  "unending_despair",
  "radiant_virtue",
  "dawnshroud",
  "searing_crown",
  "mantle_of_the_twelfth_hour",
  "yordle_trap",
  "dead_mans_plate",
  "fimbulwinter",
  "winters_approach",
]);

const AD_ARTILLERY_UNLOCKED_ITEM_IDS = new Set([
  "youmuus_ghostblade",
  "eclipse",
  "serpents_fang",
  "edge_of_night",
  "duskblade_of_draktharr",
  "muramana",
  "seryldas_grudge",
  "lord_dominiks_regards",
  "mortal_reminder",
  "spear_of_shojin",
  "essence_reaver",
  "the_collector",
  "infinity_edge",
]);

const AD_ARTILLERY_SIGNATURE_IDS = new Set([
  "eclipse",
  "youmuus_ghostblade",
  "muramana",
  "seryldas_grudge",
  "spear_of_shojin",
]);

const AD_ARTILLERY_SLOT1_IDS = new Set([
  "eclipse",
  "youmuus_ghostblade",
]);

const AD_ARTILLERY_SURVIVE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "sundered_sky",
  "deaths_dance",
  "maw_of_malmortius",
  "edge_of_night",
  "spear_of_shojin",
  "guardian_angel",
]);

function isAdArtilleryCaster(
  champion: Champion,
  kit?: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  if (cid === "jayce") return true;
  const resolvedKit = kit ?? analyzeChampionKit(champion);
  return resolvedKit.playstyleTag === "Artillery AD Caster / Lethality-Crit";
}

function isSpellWeavingCritCaster(
  champion: Champion,
  kit: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  if (CRIT_SKIRMISHER_IDS.has(cid)) return false;
  return (
    SPELL_WEAVING_CRIT_CASTER_IDS.has(cid) ||
    kit.playstyleTag === "Spell-Weaving Crit Caster" ||
    (kit.critAffinity >= 0.8 && !kit.needsAttackSpeed)
  );
}

function isAdComboCasterDiver(
  champion: Champion,
  archetype: ChampionArchetype,
  kit: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  if (
    champion.isRanged ||
    CRIT_SKIRMISHER_IDS.has(cid) ||
    isAdArtilleryCaster(champion, kit)
  ) {
    return false;
  }
  if (AD_COMBO_CASTER_DIVER_IDS.has(cid)) return true;
  return (
    archetype === "ADFighter" &&
    kit.sheenAffinity < 0.3 &&
    !kit.needsAttackSpeed
  );
}

function isResistScalingWarden(
  champion: Champion,
  kit: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  return (
    RESIST_SCALING_WARDEN_IDS.has(cid) ||
    (kit.resistScalingWeight >= 0.7 && kit.hpScalingWeight === 0)
  );
}

const AD_COMBO_DIVER_CORE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "spear_of_shojin",
  "sundered_sky",
  "steraks_gage",
  "deaths_dance",
]);

const AD_COMBO_DIVER_SLOT1_IDS = new Set([
  "eclipse",
  "black_cleaver",
]);

const GRIEVOUS_WOUNDS_IDS = new Set([
  "thornmail",
  "mortal_reminder",
  "morellonomicon",
  "chempunk_chainsword",
]);

const BONUS_RESIST_SCALING_CHAMPION_IDS = new Set([
  "ksante",
  "k_sante",
  "ornn",
  "rammus",
  "malphite",
  "galio",
]);

function hasBonusResistAbilityScaling(champion: Champion): boolean {
  if (BONUS_RESIST_SCALING_CHAMPION_IDS.has(champion.id.toLowerCase())) {
    return true;
  }
  return champion.abilities.some(
    (ab) => (ab.scaling.bonusArmor ?? 0) > 0 || (ab.scaling.bonusMR ?? 0) > 0
  );
}

function isBruiserSkirmisherOrWarden(champion: Champion): boolean {
  const cid = champion.id.toLowerCase();
  if (CRIT_SKIRMISHER_IDS.has(cid) || isAdArtilleryCaster(champion)) return false;
  if (BRUISER_SKIRMISHER_WARDEN_IDS.has(cid)) return true;
  if (champion.isRanged) return false;
  const sub = getCombatSubclass(champion);
  if (
    sub === "Juggernaut" ||
    sub === "Diver" ||
    sub === "Skirmisher" ||
    sub === "Warden"
  ) {
    return true;
  }
  return champion.championClass === "Fighter";
}

function defaultRuneTemplate(
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  isManaless: boolean,
  allRunes: Rune[],
  isMeleeHybrid = false,
  champion?: Champion,
  kitAnalysis?: ChampionKitAnalysis
): { keystoneId: string; keystoneStacks: number; runePage: RunePage } {
  const runeIds = new Set(allRunes.map((r) => r.id));
  const pick = (preferred: string, fallback: string) =>
    runeIds.has(preferred) ? preferred : fallback;
  if (champion?.id.toLowerCase() === "darius" && runeIds.has("conqueror")) {
    return {
      keystoneId: "conqueror",
      keystoneStacks: allRunes.find((rune) => rune.id === "conqueror")?.maxStacks ?? 0,
      runePage: {
        primaryTree: "Precision",
        primaryRow1: pick("brutal", "battle_zeal"),
        primaryRow2: pick("last_stand", "cut_down"),
        primaryRow3: pick("legend_haste", "legend_alacrity"),
        secondaryTree: "Resolve",
        secondaryRune: pick("bone_plating", "overgrowth"),
      },
    };
  }
  const resolvedKit =
    kitAnalysis ?? (champion ? analyzeChampionKit(champion) : undefined);
  const isArtilleryAd = Boolean(
    champion && isAdArtilleryCaster(champion, resolvedKit)
  );
  const isSpellCritNoAs = Boolean(
    champion &&
      resolvedKit &&
      isSpellWeavingCritCaster(champion, resolvedKit) &&
      !resolvedKit.needsAttackSpeed
  );

  const wave1Id = champion?.id.toLowerCase() ?? "";
  if (champion && (WAVE1_DRAIN_BRUISER_IDS.has(wave1Id) || WAVE1_HYBRID_DIVER_IDS.has(wave1Id) || WAVE1_ON_HIT_BRUISER_IDS.has(wave1Id) || WAVE1_GRASP_IDS.has(wave1Id) || wave1Id === "gnar")) {
    const keystoneId = pick(
      wave1Id === "gnar"
        ? "fleet_footwork"
        : WAVE1_GRASP_IDS.has(wave1Id)
        ? "grasp_of_the_undying"
        : "conqueror",
      "conqueror"
    );
    const grasp = keystoneId === "grasp_of_the_undying";
    const runePage: RunePage = grasp
      ? {
          primaryTree: "Resolve",
          primaryRow1: pick("unshakeable", "courage_of_the_colossus"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("overgrowth", "perseverance"),
          secondaryTree: "Precision",
          secondaryRune: pick("legend_haste", "legend_alacrity"),
        }
      : {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick(
            wave1Id === "gnar" ? "legend_alacrity" : "legend_haste",
            "legend_alacrity"
          ),
          secondaryTree: "Resolve",
          secondaryRune: pick("overgrowth", "bone_plating"),
        };
    const keystoneObj = allRunes.find((r) => r.id === keystoneId);
    return {
      keystoneId,
      keystoneStacks: keystoneObj?.maxStacks ?? 0,
      runePage,
    };
  }

  if (champion) {
    const cid = champion.id.toLowerCase();
    const wave2DoubleCrit = CRIT_SKIRMISHER_IDS.has(cid);
    const wave3OnHit = ON_HIT_MARKSMAN_IDS.has(cid);
    if (cid === "kayn_rhaast") {
      const keystoneId = pick("conqueror", "first_strike");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("battle_zeal", "brutal"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_haste", "legend_alacrity"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (cid === "kayn_shadow") {
      const keystoneId = pick(
        focus === "Burst" ? "electrocute" : "first_strike",
        "conqueror"
      );
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Domination",
          primaryRow1: pick("sudden_impact", "cheap_shot"),
          primaryRow2: pick("chain_assault", "tyrant"),
          primaryRow3: pick("eyeball_collector", "relentless_hunter"),
          secondaryTree: "Precision",
          secondaryRune: pick("cut_down", "legend_haste"),
        },
      };
    }
    if (wave2DoubleCrit) {
      const keystoneId = pick("conqueror", "lethal_tempo");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_alacrity", "legend_haste"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (wave3OnHit) {
      const keystoneId = pick("lethal_tempo", pick("empowerment", "conqueror"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("cut_down", "coup_de_grace"),
          primaryRow3: pick("legend_alacrity", "legend_haste"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }

    if (WAVE5_TANK_SUPPORT_IDS.has(cid)) {
      const keystoneId = pick("aftershock", pick("ice_overlord", "guardian"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Resolve",
          primaryRow1: pick("font_of_life", "unshakeable"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("overgrowth", "perseverance"),
          secondaryTree: "Sorcery",
          secondaryRune: pick("glacial_augment", "revitalize"),
        },
      };
    }
    if (WAVE6_ENCHANTER_IDS.has(cid)) {
      const keystoneId = pick(focus === "Survivability" ? "guardian" : "aery", "arcane_comet");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Sorcery",
          primaryRow1: pick("manaflow_band", "font_of_life"),
          primaryRow2: pick("transcendence", "celerity"),
          primaryRow3: pick("gathering_storm", "scorch"),
          secondaryTree: "Resolve",
          secondaryRune: pick("revitalize", "bone_plating"),
        },
      };
    }
    if (cid === "rakan" || cid === "bard" || cid === "senna" || cid === "zyra" || cid === "lux") {
      const keystoneId = pick(
        cid === "senna" ? "fleet_footwork" : "glacial_augment",
        pick(cid === "senna" ? "aery" : "guardian", "arcane_comet")
      );
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: cid === "senna" ? "Precision" : "Resolve",
          primaryRow1: pick("font_of_life", "sudden_impact"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("revitalize", "overgrowth"),
          secondaryTree: "Sorcery",
          secondaryRune: pick("aery", "transcendence"),
        },
      };
    }
    if (WAVE4_BURN_ZONE_IDS.has(cid)) {
      const keystoneId = pick("arcane_comet", pick("electrocute", "first_strike"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Sorcery",
          primaryRow1: pick("manaflow_band", "axiom_arcanist"),
          primaryRow2: pick("transcendence", "absolute_focus"),
          primaryRow3: pick("scorch", "gathering_storm"),
          secondaryTree: "Domination",
          secondaryRune: pick("cheap_shot", "eyeball_collector"),
        },
      };
    }
    if (WAVE4_BATTLEMAGE_IDS.has(cid)) {
      const keystoneId = pick("conqueror", pick("phase_rush", "first_strike"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: keystoneId === "phase_rush" ? "Sorcery" : "Precision",
          primaryRow1: pick("battle_zeal", "brutal"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_haste", "transcendence"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (WAVE4_BURST_MAGE_IDS.has(cid)) {
      const keystoneId = pick(focus === "Burst" ? "electrocute" : "first_strike", pick("arcane_comet", "conqueror"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: keystoneId === "electrocute" ? "Domination" : "Sorcery",
          primaryRow1: pick("manaflow_band", "sudden_impact"),
          primaryRow2: pick("transcendence", "absolute_focus"),
          primaryRow3: pick("scorch", "gathering_storm"),
          secondaryTree: "Precision",
          secondaryRune: pick("cut_down", "coup_de_grace"),
        },
      };
    }
  }

  let keystoneId = "conqueror";
  let runePage: RunePage;

  if (isArtilleryAd) {
    if (focus === "Survivability" || focus === "SustainedDPS") {
      keystoneId = pick("conqueror", pick("first_strike", "electrocute"));
      runePage = {
        primaryTree: "Precision",
        primaryRow1: pick("brutal", "triumph"),
        primaryRow2:
          focus === "Survivability"
            ? pick("last_stand", "cut_down")
            : pick("cut_down", "last_stand"),
        primaryRow3: pick("legend_haste", "legend_bloodline"),
        secondaryTree: "Resolve",
        secondaryRune:
          focus === "Survivability"
            ? pick("bone_plating", "overgrowth")
            : pick("overgrowth", "bone_plating"),
      };
    } else {
      keystoneId = pick("first_strike", pick("electrocute", "conqueror"));
      runePage = {
        primaryTree: "Sorcery",
        primaryRow1: isManaless
          ? pick("axiom_arcanist", "botanist")
          : pick("manaflow_band", "axiom_arcanist"),
        primaryRow2: pick("transcendence", "absolute_focus"),
        primaryRow3: pick("gathering_storm", "scorch"),
        secondaryTree: runeIds.has("cut_down") ? "Precision" : "Domination",
        secondaryRune: runeIds.has("cut_down")
          ? "cut_down"
          : pick("sudden_impact", "eyeball_collector"),
      };
    }
  } else if (archetype === "Enchanter") {
    keystoneId =
      focus === "Survivability"
        ? pick("guardian", pick("aery", "conqueror"))
        : focus === "Burst"
        ? pick("arcane_comet", pick("aery", "first_strike"))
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
      focus === "SustainedDPS"
        ? pick("grasp_of_the_undying", pick("ice_overlord", "conqueror"))
        : focus === "Survivability"
        ? pick("ice_overlord", pick("guardian", "grasp_of_the_undying"))
        : pick("ice_overlord", pick("grasp_of_the_undying", "conqueror"));
    const usePrecisionSec =
      (focus === "SustainedDPS" || focus === "Burst") &&
      (runeIds.has("legend_haste") || runeIds.has("cut_down"));
    runePage = {
      primaryTree: "Resolve",
      primaryRow1: pick("unshakeable", "courage_of_the_colossus"),
      primaryRow2: pick("bone_plating", "second_wind"),
      primaryRow3: pick("overgrowth", "perseverance"),
      secondaryTree: usePrecisionSec ? "Precision" : "Sorcery",
      secondaryRune: usePrecisionSec
        ? focus === "Burst"
          ? pick("cut_down", pick("legend_haste", "triumph"))
          : pick("legend_haste", "triumph")
        : pick("transcendence", "gathering_storm"),
    };
  } else if (archetype === "APBruiser") {
    keystoneId = pick("conqueror", "electrocute");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("battle_zeal", "brutal"),
      primaryRow2:
        focus === "SustainedDPS"
          ? pick("cut_down", "last_stand")
          : pick("last_stand", "cut_down"),
      primaryRow3: pick("legend_haste", "legend_bloodline"),
      secondaryTree: "Resolve",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("overgrowth", "unshakeable"),
    };
  } else if (archetype === "ADAssassin" && !isMeleeHybrid) {
    keystoneId =
      focus === "Survivability" || focus === "SustainedDPS"
        ? pick("conqueror", pick("first_strike", "electrocute"))
        : focus === "Burst"
        ? pick("electrocute", pick("first_strike", "conqueror"))
        : pick("first_strike", pick("electrocute", "conqueror"));
    runePage = {
      primaryTree: "Domination",
      primaryRow1: pick("sudden_impact", "cheap_shot"),
      primaryRow2: pick("chain_assault", "tyrant"),
      primaryRow3: pick("eyeball_collector", "relentless_hunter"),
      secondaryTree: focus === "Survivability" ? "Resolve" : "Precision",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("cut_down", "coup_de_grace"),
    };
  } else if (archetype === "CritMarksman") {
    if (isSpellCritNoAs) {
      keystoneId =
        focus === "Burst"
          ? pick("first_strike", pick("fleet_footwork", "empowerment"))
          : focus === "SustainedDPS"
          ? pick("empowerment", pick("fleet_footwork", "first_strike"))
          : pick("fleet_footwork", pick("first_strike", "empowerment"));
      runePage =
        keystoneId === "first_strike"
          ? {
              primaryTree: "Sorcery",
              primaryRow1: isManaless
                ? pick("axiom_arcanist", "botanist")
                : pick("manaflow_band", "axiom_arcanist"),
              primaryRow2: pick("transcendence", "absolute_focus"),
              primaryRow3: pick("gathering_storm", "scorch"),
              secondaryTree: "Precision",
              secondaryRune: pick("cut_down", "legend_haste"),
            }
          : {
              primaryTree: "Precision",
              primaryRow1: pick("brutal", "triumph"),
              primaryRow2: pick("cut_down", "coup_de_grace"),
              primaryRow3: pick("legend_haste", "legend_bloodline"),
              secondaryTree: focus === "Survivability" ? "Resolve" : "Domination",
              secondaryRune:
                focus === "Survivability"
                  ? pick("bone_plating", "overgrowth")
                  : pick("eyeball_collector", "sudden_impact"),
            };
    } else {
      keystoneId =
        focus === "Survivability"
          ? pick("fleet_footwork", "lethal_tempo")
          : focus === "Burst"
          ? pick("empowerment", pick("first_strike", "lethal_tempo"))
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
    }
  } else if (archetype === "APMage") {
    if (isApBurstAssassin(champion, resolvedKit)) {
      keystoneId =
        focus === "Survivability" || focus === "SustainedDPS"
          ? pick("conqueror", pick("electrocute", "first_strike"))
          : pick("electrocute", pick("first_strike", "conqueror"));
      runePage = {
        primaryTree: "Domination",
        primaryRow1: pick("sudden_impact", "cheap_shot"),
        primaryRow2: pick("chain_assault", "tyrant"),
        primaryRow3: pick("eyeball_collector", "relentless_hunter"),
        secondaryTree: focus === "Survivability" ? "Resolve" : "Precision",
        secondaryRune:
          focus === "Survivability"
            ? pick("bone_plating", "overgrowth")
            : pick("coup_de_grace", "cut_down"),
      };
    } else {
      keystoneId =
        focus === "Survivability"
          ? pick("first_strike", pick("arcane_comet", "conqueror"))
          : focus === "Burst"
          ? pick("electrocute", pick("first_strike", "arcane_comet"))
          : focus === "SustainedDPS"
          ? pick("conqueror", pick("arcane_comet", "first_strike"))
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
    }
  } else {
    // ADFighter
    keystoneId = pick("conqueror", "empowerment");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("brutal", "triumph"),
      primaryRow2:
        focus === "SustainedDPS" || focus === "Burst"
          ? pick("cut_down", "last_stand")
          : pick("last_stand", "cut_down"),
      primaryRow3:
        focus === "SustainedDPS"
          ? pick("legend_alacrity", "legend_haste")
          : pick("legend_haste", "legend_alacrity"),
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
  chosenItems: Item[],
  champion?: Champion
): boolean {
  const isApArchetype = archetype === "APMage" || archetype === "APBruiser";
  const hasApCore = chosenItems.some((it) => AP_SCALING_CORE_IDS.has(it.id));
  const totalChosenAp = chosenItems.reduce((s, it) => s + (it.stats.ap ?? 0), 0);
  const totalChosenAd = chosenItems.reduce((s, it) => s + (it.stats.ad ?? 0), 0);
  const isApLeaning = isApArchetype || hasApCore || totalChosenAp > totalChosenAd + 30;
  const isAdLeaning =
    archetype === "CritMarksman" ||
    archetype === "ADAssassin" ||
    (archetype === "ADFighter" &&
      !(champion && isHybridChampion(champion)) &&
      !isApLeaning) ||
    totalChosenAd > totalChosenAp + 30;

  const isCandPhysicalPen =
    PHYSICAL_ONLY_PEN_IDS.has(cand.id) ||
    (cand.uniqueGroups.includes("last_whisper") && cand.id !== "terminus");
  const isCandApPen =
    AP_ONLY_PEN_IDS.has(cand.id) ||
    (cand.uniqueGroups.includes("void_pen") && cand.id !== "terminus");

  if (isApLeaning && isCandPhysicalPen) {
    return true;
  }
  if (isAdLeaning && isCandApPen) {
    return true;
  }
  const hasPhysPen = chosenItems.some(
    (it) =>
      PHYSICAL_ONLY_PEN_IDS.has(it.id) ||
      (it.uniqueGroups.includes("last_whisper") && it.id !== "terminus")
  );
  if (hasPhysPen && (AP_SCALING_CORE_IDS.has(cand.id) || isCandApPen)) {
    return true;
  }
  const hasApPen = chosenItems.some(
    (it) =>
      AP_ONLY_PEN_IDS.has(it.id) ||
      (it.uniqueGroups.includes("void_pen") && it.id !== "terminus")
  );
  if (hasApPen && isCandPhysicalPen) {
    return true;
  }
  return false;
}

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

function scoreEvaluation(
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

interface OptimizeCustomOptions {
  runeOverride?: { keystoneId: string; keystoneStacks: number; runePage: RunePage };
  customScorer?: (ev: EvaluationResult, slot: number, slotMarginalWpa?: number) => number;
  slotConstraint?: (
    cand: Item,
    slot: number,
    chosenItems: Item[]
  ) => boolean;
  bootFilterArchetype?: ChampionArchetype | "ALL";
  enforceBruiserFloors?: boolean;
  role?: DraftRole;
}

function optimizeSingleBuild(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  corePool: Item[],
  bootPool: Item[],
  allItems: Item[],
  allRunes: Rune[],
  evalTarget: TargetDummy,
  evalThreat: ThreatProfile,
  isManaless: boolean,
  options: OptimizeCustomOptions = {},
  calibration?: CalibrationProfile
): BuildConfig {
  const isMeleeHybrid = !champion.isRanged && isHybridChampion(champion);
  const kitAnalysis = analyzeChampionKit(champion);
  const counterCtx = computeCounterTriangleContext(champion, evalTarget, evalThreat);
  const laneEdge: MatchupAdvantage = evalThreat.matchupEdge ?? (counterCtx.laneMatchupWeight > 0.08 ? "Advantaged" : counterCtx.laneMatchupWeight < -0.08 ? "Countered" : "Even");
  const laneScenario = getLaneScenarioCode(laneEdge, evalThreat.liveGameState ?? "EvenOrAhead");
  const counteredArmorLane = Boolean(
    evalThreat.enemyLaner &&
      ["ambessa", "renekton", "jax", "riven", "camille", "irelia"].includes(champion.id.toLowerCase()) &&
      ["garen", "darius", "sett", "mordekaiser"].includes(evalThreat.enemyLaner.id.toLowerCase()) &&
      laneEdge === "Countered"
  );
  const runeTemplate =
    options.runeOverride ??
    defaultRuneTemplate(
      archetype,
      focus,
      isManaless,
      allRunes,
      isMeleeHybrid,
      champion,
      kitAnalysis
    );
  const keystone = allRunes.find((rune) => rune.slot === "keystone" && rune.id === runeTemplate.keystoneId && rune.id !== "none")
    ?? allRunes.find((rune) => rune.slot === "keystone" && rune.id !== "none");
  const keystoneId = keystone?.id ?? "none";
  const keystoneStacks = keystone?.id === runeTemplate.keystoneId
    ? runeTemplate.keystoneStacks
    : keystone?.maxStacks ?? 0;
  const page = runeTemplate.runePage;
  const minors = allRunes.filter((rune) =>
    rune.slot === "minor" && (rune.row === 1 || rune.row === 2 || rune.row === 3)
  );
  const trees = ["Domination", "Precision", "Resolve", "Sorcery"] as const;
  const completeTrees = trees.filter((tree) =>
    [1, 2, 3].every((row) => minors.some((rune) => rune.tree === tree && rune.row === row))
  );
  const primaryTree = completeTrees.includes(page.primaryTree) ? page.primaryTree : completeTrees[0] ?? page.primaryTree;
  const pickMinor = (preferred: string, tree: RunePage["primaryTree"], row?: 1 | 2 | 3) => {
    const candidates = minors.filter((rune) => rune.tree === tree && (row === undefined || rune.row === row));
    // Partial catalogs used by combat callers may omit a whole rune row.
    return candidates.find((rune) => rune.id === preferred)?.id ?? candidates[0]?.id ?? preferred;
  };
  const secondaryTrees = trees.filter((tree) => tree !== primaryTree && minors.some((rune) => rune.tree === tree));
  const fallbackSecondaryTree = primaryTree === "Resolve" ? "Precision" : "Resolve";
  const secondaryTree = secondaryTrees.includes(page.secondaryTree)
    ? page.secondaryTree
    : secondaryTrees.find((tree) => minors.some((rune) => rune.tree === tree && rune.id === page.secondaryRune))
      ?? secondaryTrees[0] ?? fallbackSecondaryTree;
  const runePage: RunePage = {
    primaryTree,
    primaryRow1: pickMinor(page.primaryRow1, primaryTree, 1),
    primaryRow2: pickMinor(page.primaryRow2, primaryTree, 2),
    primaryRow3: pickMinor(page.primaryRow3, primaryTree, 3),
    secondaryTree,
    secondaryRune: pickMinor(page.secondaryRune, secondaryTree),
  };

  const chosenIds: string[] = [];
  const chosenItems: Item[] = [];
  const chosenNames = new Set<string>();
  const usedGroups = new Set<string>();
  const isBruiserWarden = isBruiserSkirmisherOrWarden(champion);
  const isSpellCritCaster = isSpellWeavingCritCaster(champion, kitAnalysis);
  const isAdArtillery = isAdArtilleryCaster(champion, kitAnalysis);
  const isAdComboDiver = isAdComboCasterDiver(champion, archetype, kitAnalysis);
  const isResistWarden = isResistScalingWarden(champion, kitAnalysis);
  const isHeavyTankTarget = evalTarget.armor >= 150 || evalTarget.mr >= 130;
  const forcedSupportQuestId = supportQuestItemId(champion, archetype, options.role);

  for (let slot = 0; slot < 5; slot++) {
    const evalLevel = slot === 0 ? 7 : slot === 1 ? 10 : slot === 2 ? 12 : 15;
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
        !(hasArmorPenShred && ARMOR_PEN_SHRED_IDS.has(cand.id)) &&
        !(
          cand.id === "maw_of_malmortius" &&
          WAVE1_DRAIN_BRUISER_IDS.has(champion.id.toLowerCase()) &&
          evalThreat.magicShare < 0.22
        )
    ).filter((cand) => !(laneScenario === "COUNTERED_BEHIND" && slot < 2 && ["black_cleaver", "spear_of_shojin", "warmogs_armor"].includes(cand.id)));
    const chosenCritChance = chosenItems.reduce(
      (sum, it) => sum + (it.stats.critChance ?? 0),
      0
    );
    const allowInfinityEdge =
      chosenCritChance >= 0.15 ||
      kitAnalysis.critAffinity >= 0.85 ||
      isDoubleCritChampion(champion);
    const critSafeAvailable = available.filter(
      (cand) => cand.id !== "infinity_edge" || allowInfinityEdge
    );
    const effectiveAvailable =
      critSafeAvailable.length > 0 ? critSafeAvailable : available;
    const preferDuskOverSunderer =
      (archetype === "APBruiser" ||
        isHybridChampion(champion) ||
        options.enforceBruiserFloors) &&
      evalTarget.maxHP < 3600 &&
      effectiveAvailable.some((c) => c.id === "dusk_and_dawn");
    const stagedPool = effectiveAvailable.filter(
      (cand) =>
        isCandidateAllowedAtSlot(
          cand,
          slot,
          archetype,
          focus,
          evalTarget,
          champion,
          chosenItems,
          kitAnalysis
        ) &&
        !hasSplitPenConflict(cand, archetype, chosenItems, champion) &&
        !(preferDuskOverSunderer && cand.id === "divine_sunderer") &&
        !(
          evalThreat.hasHeavyHealing &&
          archetype === "CritMarksman" &&
          slot < 2 &&
          !isHeavyTankTarget &&
          cand.id === "black_cleaver"
        )
    );
    let basePool = stagedPool.length > 0 ? stagedPool : effectiveAvailable;

    if (isResistWarden) {
      const resistOnlyPool = basePool.filter(
        (cand) => !ZERO_RESIST_PURE_HP_IDS.has(cand.id)
      );
      if (resistOnlyPool.length > 0) {
        basePool = resistOnlyPool;
      }
    }

    // Slot 1 must be a true 1st-item spike when available in the pool
    if (slot === 0) {
      if (forcedSupportQuestId) {
        const supportQuest = basePool.filter((cand) => cand.id === forcedSupportQuestId);
        if (supportQuest.length > 0) {
          basePool = supportQuest;
        }
      }
      const spikePool = basePool.filter((cand) => TRUE_SLOT_1_SPIKE_IDS.has(cand.id));
      if (spikePool.length > 0 && !forcedSupportQuestId) {
        basePool = spikePool;
      }
      if (!forcedSupportQuestId && CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase())) {
        const infinityEdgePool = basePool.filter((cand) => cand.id === "infinity_edge");
        if (infinityEdgePool.length > 0) basePool = infinityEdgePool;
      }
      if (!forcedSupportQuestId && isSpellCritCaster) {
        const spellCritSlot1 = basePool.filter(
          (cand) => cand.id === "trinity_force" || cand.id === "essence_reaver"
        );
        if (spellCritSlot1.length > 0) {
          basePool = spellCritSlot1;
        }
      } else if (!forcedSupportQuestId && isAdArtillery) {
        const artillerySlot1 = basePool.filter((cand) =>
          focus === "Survivability"
            ? cand.id === "eclipse" ||
              cand.id === "black_cleaver" ||
              cand.id === "sundered_sky"
            : AD_ARTILLERY_SLOT1_IDS.has(cand.id)
        );
        if (artillerySlot1.length > 0) {
          basePool = artillerySlot1;
        }
      } else if (!forcedSupportQuestId && isAdComboDiver) {
        const diverSlot1 = basePool.filter((cand) =>
          AD_COMBO_DIVER_SLOT1_IDS.has(cand.id)
        );
        if (diverSlot1.length > 0) {
          basePool = diverSlot1;
        }
      } else if (
        !forcedSupportQuestId &&
        isBruiserWarden &&
        kitAnalysis.sheenAffinity >= 0.3 &&
        kitAnalysis.burnAffinity < 0.75
      ) {
        const bruiserCorePool = basePool.filter(
          (cand) =>
            BRUISER_SLOT_1_2_CORE_IDS.has(cand.id) ||
            (IMMOLATE_TANK_IDS.has(champion.id.toLowerCase()) &&
              (cand.id === "sunfire_aegis" || cand.id === "hollow_radiance"))
        );
        if (bruiserCorePool.length > 0) {
          basePool = bruiserCorePool;
        }
      }
    }

    if (
      slot === 1 &&
      CRIT_SKIRMISHER_IDS.has(champion.id.toLowerCase())
    ) {
      const secondCritPool = basePool.filter((cand) => WAVE2_DOUBLE_CRIT_IDS.has(cand.id));
      if (secondCritPool.length > 0) basePool = secondCritPool;
    }

    if (
      archetype === "CritMarksman" &&
      !ON_HIT_MARKSMAN_IDS.has(champion.id.toLowerCase()) &&
      !isSpellCritCaster &&
      slot < 3
    ) {
      const critCorePool = basePool.filter((cand) => WAVE3_CRIT_CORE_IDS.has(cand.id));
      if (critCorePool.length > 0) basePool = critCorePool;
    }

    const cid = champion.id.toLowerCase();
    if (slot <= 2 && WAVE4_BURN_ZONE_IDS.has(cid) && !forcedSupportQuestId) {
      const burnPool = basePool.filter((cand) =>
        slot === 0
          ? cand.id === "blackfire_torch" || cand.id === "liandrys_torment"
          : slot === 1
          ? cand.id === "liandrys_torment" || cand.id === "rylais_crystal_scepter"
          : WAVE4_BURN_CORE_IDS.has(cand.id)
      );
      if (burnPool.length > 0) basePool = burnPool;
    }
    if (slot <= 2 && WAVE4_BATTLEMAGE_IDS.has(cid) && !forcedSupportQuestId) {
      const battlemagePool = basePool.filter((cand) =>
        slot === 0
          ? cand.id === "riftmaker" || cand.id === "rod_of_ages" || cand.id === "cosmic_drive"
          : WAVE4_BATTLEMAGE_CORE_IDS.has(cand.id)
      );
      if (battlemagePool.length > 0) basePool = battlemagePool;
    }
    if (slot <= 2 && WAVE4_BURST_MAGE_IDS.has(cid) && !forcedSupportQuestId) {
      const burstPool = basePool.filter((cand) =>
        slot === 0
          ? cand.id === "ludens_echo" || cand.id === "malignance"
          : slot === 1
          ? cand.id === "infinity_orb" || cand.id === "rabadons_deathcap"
          : WAVE4_BURST_CORE_IDS.has(cand.id)
      );
      if (burstPool.length > 0) basePool = burstPool;
    }
    if (archetype === "VanguardTank" && slot <= 2) {
      const tankPool = basePool.filter((cand) =>
        WAVE5_TANK_SUPPORT_IDS.has(cid)
          ? WAVE5_SUPPORT_CORE_IDS.has(cand.id)
          : WAVE5_TANK_CORE_IDS.has(cand.id)
      );
      if (tankPool.length > 0) basePool = tankPool;
    }
    if (cid === "amumu" && slot <= 1) {
      const amumuCandidates = [
        ...basePool,
        ...available.filter((candidate) => !basePool.some((item) => item.id === candidate.id)),
      ];
      const amumuDotPool = amumuCandidates.filter((cand) =>
        slot === 0
          ? cand.id === (evalThreat.magicShare >= 0.5 ? "hollow_radiance" : "sunfire_aegis")
          : cand.id === "liandrys_torment"
      );
      if (amumuDotPool.length > 0) basePool = amumuDotPool;
    }
    if (archetype === "Enchanter" && slot >= 1 && slot <= 3) {
      const enchanterPool = basePool.filter((cand) => WAVE6_ENCHANTER_CORE_IDS.has(cand.id));
      if (enchanterPool.length > 0) basePool = enchanterPool;
    }

    if (isAdArtillery && slot === 1) {
      const manaCorePool = basePool.filter((cand) => cand.id === "muramana");
      if (manaCorePool.length > 0) basePool = manaCorePool;
    }
    if (isAdArtillery && slot === 2) {
      const artilleryPenPool = basePool.filter((cand) =>
        ["seryldas_grudge", "lord_dominiks_regards", "mortal_reminder"].includes(cand.id)
      );
      if (artilleryPenPool.length > 0) basePool = artilleryPenPool;
    }

    if (slot === 2 && WAVE1_DRAIN_BRUISER_IDS.has(champion.id.toLowerCase())) {
      const penPool = basePool.filter((cand) => WAVE1_ARMOR_PEN_CORE_IDS.has(cand.id));
      if (penPool.length > 0) basePool = penPool;
    }

    if (WAVE1_ON_HIT_BRUISER_IDS.has(champion.id.toLowerCase())) {
      const onHitPool = basePool.filter((cand) =>
        ["trinity_force", "blade_of_the_ruined_king", "black_cleaver", "steraks_gage", "guinsoos_rageblade"].includes(cand.id)
      );
      if (slot <= 2 && onHitPool.length > 0) basePool = onHitPool;
    }

    // Bruisers, Skirmishers & Wardens: lock in a Sheen core in Slot 1-2 against standard targets
    if (
      isBruiserWarden &&
      kitAnalysis.sheenAffinity >= 0.3 &&
      kitAnalysis.burnAffinity < 0.75 &&
      slot === 1 &&
      !isHeavyTankTarget
    ) {
      const hasSpellblade = chosenItems.some((it) =>
        it.uniqueGroups.includes("spellblade")
      );
      if (!hasSpellblade) {
        const sheenPool = basePool.filter((cand) => SHEEN_CORE_IDS.has(cand.id));
        if (sheenPool.length > 0) {
          basePool = sheenPool;
        }
      }
    }

    // Fighters & Hybrid Bruisers: enforce +550 bonus HP and +25 Ability Haste floor by Item 3,
    // and at least 1 dedicated defensive/anti-burst item by Item 5 when facing Standard/Menacing threats.
    const isBruiserOrHybrid =
      !isAdArtillery &&
      (options.enforceBruiserFloors ||
        archetype === "ADFighter" ||
        archetype === "APBruiser");
    if (isBruiserOrHybrid && slot === 2) {
      const curHP = chosenItems.reduce((s, it) => s + (it.stats.hp ?? 0), 0);
      const curAH = chosenItems.reduce((s, it) => s + (it.stats.abilityHaste ?? 0), 0);
      const needHP = curHP < 550;
      const needAH = curAH < 25;
      if (needHP || needAH) {
        const floorCandidates = [
          ...basePool,
          ...available.filter((candidate) => !basePool.some((item) => item.id === candidate.id)),
        ];
        const bothFloor = floorCandidates.filter(
          (c) =>
            (!needHP || curHP + (c.stats.hp ?? 0) >= 550) &&
            (!needAH || curAH + (c.stats.abilityHaste ?? 0) >= 25)
        );
        if (bothFloor.length > 0) {
          basePool = bothFloor;
        } else {
          const partialFloor = floorCandidates.filter(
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

    // Ranked defaults for the two audited bruiser kits. Their AP/hybrid paths
    // remain available through the explicit Burst and SustainedDPS variants.
    if (focus === "Standard" && slot < 5 && (cid === "jax" || cid === "darius")) {
      const rankedCore = cid === "jax"
        ? ["trinity_force", "sundered_sky", "blade_of_the_ruined_king", "spear_of_shojin", "steraks_gage"][slot]
        : ["trinity_force", "black_cleaver", "steraks_gage", "dead_mans_plate", "amaranths_twinguard"][slot];
      const rankedPool = basePool.filter((candidate) => candidate.id === rankedCore);
      if (rankedPool.length > 0) basePool = rankedPool;
    }

    if (["ADVANTAGED_BEHIND", "COUNTERED_BEHIND"].includes(laneScenario) && slot < 2) {
      const stabilizers = basePool.filter((candidate) => ["eclipse", "deaths_dance", "riftmaker", "steraks_gage", "frozen_heart", "randuins_omen", "kaenic_rookern", "force_of_nature"].includes(candidate.id));
      if (stabilizers.length > 0) basePool = stabilizers;
    }
    if (laneScenario === "COUNTERED_AHEAD" && slot < 2) {
      const protection = basePool.filter((candidate) => ["deaths_dance", "steraks_gage", "kaenic_rookern", "unending_despair"].includes(candidate.id));
      if (protection.length > 0) basePool = protection;
    }

    const isApDefensivePick = (it: Item) =>
      DEDICATED_DEFENSIVE_IDS.has(it.id) ||
      (archetype === "APBruiser" && AP_DEFENSIVE_RESISTS_IDS.has(it.id));
    if (
      isBruiserOrHybrid &&
      slot === 4 &&
      evalThreat.incomingBurst >= 2000 &&
      !chosenItems.some(isApDefensivePick)
    ) {
      const defPool = basePool.filter(isApDefensivePick);
      if (defPool.length > 0) {
        basePool = defPool;
      }
    }

    if (counteredArmorLane) {
      const forcedId = slot === 0
        ? "eclipse"
        : slot === 1
          ? (available.some((candidate) => candidate.id === "deaths_dance") ? "deaths_dance" : "seryldas_grudge")
          : slot === 2
            ? "steraks_gage"
            : undefined;
      if (forcedId) {
        const forced = basePool.filter((candidate) => candidate.id === forcedId);
        if (forced.length > 0) basePool = forced;
      }
    }

    const constrainedPool = options.slotConstraint
      ? basePool.filter((cand) =>
          options.slotConstraint!(cand, slot, chosenItems)
        )
      : basePool;
    const candidates = constrainedPool.length > 0 ? constrainedPool : basePool;

    const baseSlotEval = evaluateBuild(
      champion,
      evalLevel,
      {
        itemIds: [...chosenIds],
        keystoneId,
        keystoneStacks,
        runePage,
      },
      allItems,
      allRunes,
      evalTarget,
      evalThreat,
      calibration
    );
    const baseSlotWpa = baseSlotEval.wpa?.wpaPoints ?? 0;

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
        evalThreat,
        calibration
      );
      const slotMarginalWpa = (ev.wpa?.wpaPoints ?? 0) - baseSlotWpa;
      const score = options.customScorer
        ? options.customScorer(ev, slot, slotMarginalWpa)
        : scoreEvaluation(
            ev,
            archetype,
            focus,
            slot,
            counterCtx,
            champion,
            cand,
            evalThreat,
            chosenItems,
            kitAnalysis,
            slotMarginalWpa
          );
      const earlyTempo = calibration?.enabled
        ? calibration.earlyGameSlotBias * (slot <= 2 ? 260 : -45)
        : 0;
      const lane = evalThreat.enemyLaner;
      const laneDefense = lane && slot < 2 && counterCtx.laneMatchupWeight < 0
        ? -counterCtx.laneMatchupWeight * ((cand.stats.armor ?? 0) * (1 - lane.magicShare)
          + (cand.stats.mr ?? 0) * lane.magicShare + (cand.stats.hp ?? 0) * .06)
        : 0;
      let teamCounter = 0;
      if (slot >= 2) {
        if (evalThreat.hasHeavyShields && cand.utilityTags?.includes("Anti-Shield")) teamCounter += 140;
        if (evalThreat.hasCritCarries && cand.id === "randuins_omen") teamCounter += 160;
        if (evalThreat.hasPercentHpShred) teamCounter += ((cand.stats.armor ?? 0) * (1 - evalThreat.magicShare)
          + (cand.stats.mr ?? 0) * evalThreat.magicShare) * 1.5;
      }
      const costEfficiency = cand.cost > 0 ? slotMarginalWpa / (cand.cost / 1000) : 0;
      const economyWeight = slot <= 2 || slot === 5 ? 18 : 4;
      const adjustedScore = score + earlyTempo + laneDefense + teamCounter + costEfficiency * economyWeight;
      if (adjustedScore > bestScore) {
        bestScore = adjustedScore;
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
  const isMeleeBruiser = isMeleeBruiserFighterOrTank(
    bootFilterArch ?? archetype,
    champion
  );
  const juggernautBootSafe = (b: Item) =>
    !(champion.subclass === "Juggernaut" && JUGGERNAUT_FORBIDDEN_BOOT_IDS.has(b.id));
  const filteredBoots = bootPool
    .filter((b) =>
      isBootAllowedForArchetype(
        b,
        bootFilterArch ?? archetype,
        focus,
        champion
      )
    )
    .filter((b) => !hasSplitPenConflict(b, archetype, chosenItems, champion));

  const t3Filtered = filteredBoots.filter(isT3Boot);
  const t3All = bootPool.filter(
    (b) =>
      isT3Boot(b) &&
      juggernautBootSafe(b) &&
      !hasSplitPenConflict(b, archetype, chosenItems, champion)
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
    const hasExplicitLaneContext = Boolean(
      evalThreat.enemyLaner ||
      evalThreat.matchupEdge ||
      (evalThreat.liveGameState && evalThreat.liveGameState !== "EvenOrAhead")
    );
    if (hasExplicitLaneContext) {
      const preferredBoot = selectLaneBootId(
        champion,
        null,
        laneEdge,
        evalThreat.liveGameState ?? "EvenOrAhead",
        evalThreat
      );
      if (boot.id === preferredBoot) bonus += 100000;
    }
    if (laneScenario === "ADVANTAGED_AHEAD" && ["armorcrusher_boots", "spellslingers_shoes", "immortal_treads", "gunmetal_greaves"].includes(boot.id)) bonus += 1800;
    if (["ADVANTAGED_BEHIND", "COUNTERED_BEHIND"].includes(laneScenario) && ["plated_steelcaps", "armored_advance", "mercurys_treads", "chainlaced_crushers"].includes(boot.id)) bonus += 2400;
    if (laneScenario === "COUNTERED_AHEAD" && ["deaths_dance", "steraks_gage", "kaenic_rookern", "unending_despair"].some((id) => chosenIds.includes(id))) bonus += 500;
    const useDefBootTiebreak = !isSnowballBootMode(focus);
    if (useDefBootTiebreak && isMeleeBruiser) {
      const highApOrCc =
        (champion.id.toLowerCase() === "galio" && evalThreat.magicShare >= 0.2) ||
        evalThreat.magicShare >= 0.45 ||
        counterCtx.tenacityWeightMultiplier > 1 ||
        (evalThreat.enemyMagicPenPct ?? 0) >= 0.25;
      if (highApOrCc) {
        if (boot.id === "chainlaced_crushers") bonus += 1500;
        else if (boot.id === "mercurys_treads") bonus += 750;
      } else {
        if (boot.id === "armored_advance") bonus += 1500;
        else if (boot.id === "plated_steelcaps") bonus += 750;
      }
    } else if (useDefBootTiebreak && (!isAdArtillery || focus === "Survivability")) {
      if (boot.id === "chainlaced_crushers" && evalThreat.magicShare >= 0.45) bonus += 45;
      if (boot.id === "armored_advance" && evalThreat.magicShare < 0.45) bonus += 45;
      if (boot.id === "immortal_treads" && options.enforceBruiserFloors) bonus += 30;
    }
    if (boot.id === "spellslingers_shoes" && (archetype === "APMage" || archetype === "APBruiser")) {
      bonus +=
        isApBurstAssassin(champion, analyzeChampionKit(champion)) &&
        (focus === "Standard" || focus === "Burst")
          ? 120
          : 30;
    }
    if (
      boot.id === "armorcrusher_boots" &&
      (archetype === "ADAssassin" ||
        (isAdArtillery && (focus === "Standard" || focus === "Burst")))
    ) {
      bonus += isAdArtillery ? 120 : 30;
    }
    if (boot.id === "gunmetal_greaves" && archetype === "CritMarksman") {
      bonus += kitAnalysis.needsAttackSpeed ? 30 : -40;
    }
    if (boot.id === "crimson_lucidity" && (archetype === "Enchanter" || (archetype === "CritMarksman" && !kitAnalysis.needsAttackSpeed))) {
      bonus += 30;
    }
    if (useDefBootTiebreak && counterCtx.tenacityWeightMultiplier > 1 && (boot.stats.tenacity ?? 0) > 0) {
      bonus += 50 * (counterCtx.tenacityWeightMultiplier - 1);
    }
    return bonus;
  };

  const baseBootEval = evaluateBuild(
    champion,
    15,
    {
      itemIds: [...chosenIds],
      keystoneId,
      keystoneStacks,
      runePage,
    },
    allItems,
    allRunes,
    evalTarget,
    evalThreat
  );
  const baseBootWpa = baseBootEval.wpa?.wpaPoints ?? 0;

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
    const slotMarginalWpa = (ev.wpa?.wpaPoints ?? 0) - baseBootWpa;
    const baseScore = options.customScorer
      ? options.customScorer(ev, 5, slotMarginalWpa)
      : scoreEvaluation(
          ev,
          archetype,
          focus,
          5,
          counterCtx,
          champion,
          boot,
          evalThreat,
          chosenItems,
          kitAnalysis,
          slotMarginalWpa
        );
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
      const slotMarginalWpa = (ev.wpa?.wpaPoints ?? 0) - baseBootWpa;
      const baseScore = options.customScorer
        ? options.customScorer(ev, 5, slotMarginalWpa)
        : scoreEvaluation(
            ev,
            archetype,
            focus,
            5,
            counterCtx,
            champion,
            boot,
            evalThreat,
            chosenItems,
            kitAnalysis,
            slotMarginalWpa
          );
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
  threat?: ThreatProfile
): Array<{
  id: string;
  label: string;
  focus: StrategyFocus;
  description: string;
  evalTarget: TargetDummy;
}> {
  const targetLabel = `${target.armor} AR / ${target.mr} MR`;
  const safeThreat = threat ?? { magicShare: 0.5, incomingBurst: 2800 };
  const threatLabel = `${Math.round(safeThreat.magicShare * 100)}% Magic, ${safeThreat.incomingBurst} Burst`;

  if (archetype === "Enchanter") {
    return [
      {
        id: `${champion.id}_starter_standard`,
        label: "Standard Ranked (Spike & Scale)",
        focus: "Standard",
        description: "Balanced Ally Heal/Shield Output, Haste & Team Impact across Slots 1–6.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_burst`,
        label: "Pure Burst (Catch Off-Guard)",
        focus: "Burst",
        description: `Maximizes 1-rotation comboBurst & AP burst vs ${targetLabel}.`,
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_dps`,
        label: "Max Sustained DPS (Shredder)",
        focus: "SustainedDPS",
        description: "Prioritizes extended DPS, Team Damage Amp, Anti-Heal & Peel uptime.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_survival`,
        label: "Survive Lane & Outscale",
        focus: "Survivability",
        description: `Maximizes Weighted EHP, burst survival & team shields (${threatLabel}).`,
        evalTarget: target,
      },
    ];
  }

  if (archetype === "VanguardTank") {
    return [
      {
        id: `${champion.id}_starter_standard`,
        label: "Standard Ranked (Spike & Scale)",
        focus: "Standard",
        description: "Balanced Slot 1–2 Warden/Vanguard core, Threat-Weighted EHP & Peel uptime.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_burst`,
        label: "Pure Burst (Catch Off-Guard)",
        focus: "Burst",
        description: `Maximizes 1-rotation comboBurst & Spellblade/engage burst vs ${targetLabel}.`,
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_dps`,
        label: "Max Sustained DPS (Shredder)",
        focus: "SustainedDPS",
        description: "Maximizes 6s sustained DPS, AS slow, shred & extended skirmish uptime.",
        evalTarget: target,
      },
      {
        id: `${champion.id}_starter_survival`,
        label: "Survive Lane & Outscale",
        focus: "Survivability",
        description: `Maximizes Weighted EHP, burst survival, Tenacity & late-game resist scaling (${threatLabel}).`,
        evalTarget: target,
      },
    ];
  }

  return [
    {
      id: `${champion.id}_starter_standard`,
      label: "Standard Ranked (Spike & Scale)",
      focus: "Standard",
      description: `Balanced Slot 1–2 Sheen/Bruiser spike + Threat-Weighted EHP vs ${targetLabel}.`,
      evalTarget: target,
    },
    {
      id: `${champion.id}_starter_burst`,
      label: "Pure Burst (Catch Off-Guard)",
      focus: "Burst",
      description: `Maximizes 1-rotation comboBurst + penetration/spellblade burst vs ${targetLabel}.`,
      evalTarget: target,
    },
    {
      id: `${champion.id}_starter_dps`,
      label: "Max Sustained DPS (Shredder)",
      focus: "SustainedDPS",
      description: `Maximizes 6-second autoDps + sustained ability DPS + on-hit/penetration vs ${targetLabel}.`,
      evalTarget: target,
    },
    {
      id: `${champion.id}_starter_survival`,
      label: "Survive Lane & Outscale",
      focus: "Survivability",
      description: `Maximizes Weighted EHP, burst survival, sustain/shields & late-game scaling (${threatLabel}).`,
      evalTarget: target,
    },
  ];
}

export function generateStarterBuilds(
  champion: Champion,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 2800 },
  calibration?: CalibrationProfile,
  role?: DraftRole
): GeneratedStarterBuild[] {
  const safeThreat = threat ?? { magicShare: 0.5, incomingBurst: 2800 };
  const archetype = inferChampionArchetype(champion);
  const isManaless = isManalessChampion(champion);

  const englishPool = items.filter((it) => {
    if (it.englishVerified === false) return false;
    if (
      isManaless &&
      ((it.stats.mana ?? 0) > 0 ||
        it.uniqueGroups.includes("tear") ||
        MANA_BURN_ITEM_IDS.has(it.id))
    ) {
      return false;
    }
    return true;
  });

  const bootPool = englishPool.filter(isBootItem);
  const isSupport = role === "Support" || isSupportChampion(champion, archetype);
  const nonBootPool = englishPool.filter(
    (it) =>
      !isBootItem(it) &&
      (isSupport || !it.uniqueGroups.includes("support_quest"))
  );
  const specs = getVariantSpecs(champion, archetype, target, safeThreat);

  const results = specs.map((spec) => {
    const filteredCore = nonBootPool.filter((it) =>
      isItemAllowedForArchetype(
        it,
        champion,
        archetype,
        spec.focus,
        Boolean(safeThreat.hasHeavyHealing)
      )
    );
    const kitHybridPool = isHybridChampion(champion)
      ? nonBootPool.filter((it) => isKitHybridCandidate(champion, it))
      : [];
    const corePool = Array.from(
      new Map(
        [...filteredCore, ...kitHybridPool].map((item) => [item.id, item])
      ).values()
    );
    const usableCorePool = corePool.length >= 5 ? corePool : nonBootPool;

    const build = optimizeSingleBuild(
      champion,
      archetype,
      spec.focus,
      usableCorePool,
      bootPool,
      items,
      runes,
      spec.evalTarget,
      safeThreat,
      isManaless,
      { role },
      calibration
    );

    const evaluation = evaluateBuild(
      champion,
      15,
      build,
      items,
      runes,
      target,
      safeThreat,
      calibration
    );

    return {
      id: spec.id,
      label: spec.label,
      focus: spec.focus,
      archetype,
      description: spec.description,
      build,
      evaluation,
      flexPivots: [],
    };
  });

  const standardIdx = results.findIndex((r) => r.focus === "Standard");
  const burstIdx = results.findIndex((r) => r.focus === "Burst");

  if (standardIdx !== -1 && burstIdx !== -1) {
    const standard = results[standardIdx];
    let pureBurst = results[burstIdx];

    if (pureBurst.evaluation.comboBurst < standard.evaluation.comboBurst) {
      const burstSpec = specs[burstIdx];
      const filteredBurstCore = nonBootPool.filter((it) =>
        isItemAllowedForArchetype(
          it,
          champion,
          archetype,
          "Burst",
          Boolean(safeThreat.hasHeavyHealing)
        )
      );
      const burstHybridPool = isHybridChampion(champion)
        ? nonBootPool.filter((it) => isKitHybridCandidate(champion, it))
        : [];
      const burstCorePool = Array.from(
        new Map(
          [...filteredBurstCore, ...burstHybridPool].map((item) => [item.id, item])
        ).values()
      );
      const usableBurstCorePool = burstCorePool.length >= 5 ? burstCorePool : nonBootPool;

      const isMeleeHybrid = !champion.isRanged && isHybridChampion(champion);
      const standardRunePage =
        standard.build.runePage ??
        defaultRuneTemplate(
          archetype,
          "Standard",
          isManaless,
          runes,
          isMeleeHybrid,
          champion
        ).runePage;

      const candidateRunes: Array<{
        keystoneId: string;
        keystoneStacks: number;
        runePage: RunePage;
      }> = [
        {
          keystoneId: standard.build.keystoneId,
          keystoneStacks: standard.build.keystoneStacks,
          runePage: standardRunePage,
        },
      ];

      const runeIds = new Set(runes.map((r) => r.id));
      const pickRune = (preferred: string, fallback: string) =>
        runeIds.has(preferred) ? preferred : fallback;
      const candidateKeystones =
        archetype === "VanguardTank" || hasBonusResistAbilityScaling(champion)
          ? ["ice_overlord", "electrocute", "first_strike"]
          : isApBurstAssassin(champion, analyzeChampionKit(champion))
          ? ["electrocute"]
          : ["first_strike", "electrocute", "empowerment"];

      for (const ksId of candidateKeystones) {
        if (!runeIds.has(ksId)) continue;
        const ksObj = runes.find((r) => r.id === ksId);
        candidateRunes.push({
          keystoneId: ksId,
          keystoneStacks: ksObj?.maxStacks ?? 0,
          runePage: {
            ...standardRunePage,
            ...(standardRunePage.primaryTree === "Precision"
              ? { primaryRow2: pickRune("cut_down", standardRunePage.primaryRow2) }
              : {}),
          },
        });
      }

      for (const runeOverride of candidateRunes) {
        const candidateBuild = optimizeSingleBuild(
          champion,
          archetype,
          "Burst",
          usableBurstCorePool,
          bootPool,
          items,
          runes,
          burstSpec.evalTarget,
          safeThreat,
          isManaless,
          { runeOverride }
        );
        const candidateEval = evaluateBuild(
          champion,
          15,
          candidateBuild,
          items,
          runes,
          target,
          safeThreat
        );
        if (candidateEval.comboBurst > pureBurst.evaluation.comboBurst) {
          pureBurst = {
            ...pureBurst,
            build: candidateBuild,
            evaluation: candidateEval,
          };
        }
        if (pureBurst.evaluation.comboBurst >= standard.evaluation.comboBurst) {
          break;
        }
      }

      // Mathematical floor guarantee: if greedy slot-by-slot selection still trails Standard,
      // adopt Standard's exact build configuration so Pure Burst >= Standard is guaranteed.
      if (pureBurst.evaluation.comboBurst < standard.evaluation.comboBurst) {
        pureBurst = {
          ...pureBurst,
          build: {
            ...standard.build,
            itemIds: [...standard.build.itemIds],
            runePage: standard.build.runePage
              ? { ...standard.build.runePage }
              : undefined,
            minorRuneIds: standard.build.minorRuneIds
              ? [...standard.build.minorRuneIds]
              : undefined,
          },
          evaluation: standard.evaluation,
        };
      }

      results[burstIdx] = pureBurst;
    }
  }

  return results.map((sb) => ({
    ...sb,
    flexPivots: generateFlexPivots(champion, sb, items, runes, target, safeThreat),
    explanation: explainBuild(
      champion,
      sb.build,
      sb.evaluation,
      target,
      safeThreat,
      sb.label,
      items,
      runes
    ),
  }));
}

const FLEX_SCENARIOS: Array<{
  slotIndex: 3 | 4 | 5;
  label: string;
  preferredIds: string[];
  threat: Partial<ThreatProfile>;
  reason: string;
}> = [
  { slotIndex: 3, label: "Vs. Heavy Healing", preferredIds: ["mortal_reminder", "morellonomicon", "chempunk_chainsword", "thornmail"], threat: { hasHeavyHealing: true }, reason: "Cuts enemy healing while preserving the build's primary damage pattern." },
  { slotIndex: 3, label: "Vs. 3+ Tanks", preferredIds: ["seryldas_grudge", "last_whisper", "void_staff", "terminus", "black_cleaver"], threat: { enemyComposition: "HeavyFrontline", physicalShare: 0.65, magicShare: 0.35 }, reason: "Adds penetration to convert repeated damage into reliable frontline pressure." },
  { slotIndex: 4, label: "Vs. 2+ AP Threats", preferredIds: ["force_of_nature", "spirit_visage", "maw_of_malmortius", "mercurys_treads"], threat: { magicShare: 0.75, enemyMagicPenPct: 0.2 }, reason: "Raises magic resistance and sustain against repeated ability damage." },
  { slotIndex: 4, label: "Vs. Dive / Burst", preferredIds: ["guardian_angel", "steraks_gage", "deaths_dance", "randuins_omen", "frozen_heart"], threat: { enemyComposition: "DiveAssassin", incomingBurst: 4300 }, reason: "Buys survival time through burst mitigation and a safer reset window." },
  { slotIndex: 5, label: "Vs. 2+ AP Threats", preferredIds: ["chainlaced_crushers", "mercurys_treads", "spellslingers_shoes"], threat: { magicShare: 0.75, enemyMagicPenPct: 0.2 }, reason: "Converts the boot slot into MR and tenacity against AP threats." },
  { slotIndex: 5, label: "Snowball / Carry", preferredIds: ["armorcrusher_boots", "gunmetal_greaves", "crimson_lucidity", "spellslingers_shoes"], threat: { enemyComposition: "Balanced", incomingBurst: 2800 }, reason: "Accelerates offensive tempo when the team already controls the map." },
];

function isLegalFlexItem(
  candidate: Item,
  slotIndex: 3 | 4 | 5,
  champion: Champion,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  currentIds: string[],
  allItems: Item[]
): boolean {
  if (candidate.englishVerified === false || currentIds.includes(candidate.id)) return false;
  if (slotIndex === 5 && !isBootItem(candidate)) return false;
  if (slotIndex !== 5 && isBootItem(candidate)) return false;
  if (slotIndex === 5) {
    if (candidate.rangedOnly && !champion.isRanged) return false;
    if (candidate.meleeOnly && champion.isRanged) return false;
    if (!isBootAllowedForArchetype(candidate, archetype, focus, champion)) return false;
  } else if (!isItemAllowedForArchetype(candidate, champion, archetype, focus)) {
    return false;
  }
  const equipped = currentIds
    .filter((_id, index) => index !== slotIndex)
    .map((id) => allItems.find((item) => item.id === id))
    .filter((item): item is Item => Boolean(item));
  return !candidate.uniqueGroups.some((group) => equipped.some((item) => item.uniqueGroups.includes(group)));
}

function flexScenarioScore(item: Item, label: string): number {
  const id = item.id;
  if (label === "Vs. Heavy Healing") return (id.includes("mortal") || id.includes("morello") || id.includes("chempunk") || id === "thornmail" ? 1000 : 0) + (item.stats.ad ?? 0) + (item.stats.ap ?? 0);
  if (label === "Vs. 3+ Tanks") return (item.stats.percentArmorPen ?? 0) * 900 + (item.stats.percentMagicPen ?? 0) * 900 + (item.stats.ad ?? 0) + (item.stats.ap ?? 0);
  if (label === "Vs. 2+ AP Threats") return (item.stats.mr ?? 0) * 4 + (item.stats.tenacity ?? 0) * 2 + (item.stats.ap ?? 0) * 0.2;
  if (label === "Vs. Dive / Burst") return (item.stats.hp ?? 0) * 0.25 + (item.stats.armor ?? 0) * 2 + (item.stats.mr ?? 0) * 2 + (item.stats.tenacity ?? 0);
  return (item.stats.ad ?? 0) + (item.stats.ap ?? 0) + (item.stats.critChance ?? 0) * 100 + (item.stats.attackSpeedPct ?? 0) * 100;
}

export function swapFlexPivot(build: BuildConfig, pivot: FlexPivot): BuildConfig {
  const itemIds = [...build.itemIds];
  itemIds[pivot.slotIndex] = pivot.itemId;
  return { ...build, itemIds };
}

function generateFlexPivots(
  champion: Champion,
  starter: GeneratedStarterBuild,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile
): FlexPivot[] {
  const pivots: FlexPivot[] = [];
  const archetype = starter.archetype;
  for (const scenario of FLEX_SCENARIOS) {
    const legal = items.filter((item) => isLegalFlexItem(item, scenario.slotIndex, champion, archetype, starter.focus, starter.build.itemIds, items));
    if (legal.length === 0) continue;
    const ranked = [...legal].sort((a, b) => {
      const aPreferred = scenario.preferredIds.includes(a.id) ? 1 : 0;
      const bPreferred = scenario.preferredIds.includes(b.id) ? 1 : 0;
      return bPreferred - aPreferred || flexScenarioScore(b, scenario.label) - flexScenarioScore(a, scenario.label);
    });
    const candidate = ranked[0];
    if (!candidate || candidate.id === starter.build.itemIds[scenario.slotIndex]) continue;
    const scenarioThreat: ThreatProfile = { ...threat, ...scenario.threat };
    const defaultEvaluation = evaluateBuild(champion, 15, starter.build, items, runes, target, scenarioThreat);
    const swapped = swapFlexPivot(starter.build, {
      slotIndex: scenario.slotIndex,
      scenarioLabel: scenario.label,
      itemId: candidate.id,
      itemName: candidate.name,
      wpaDeltaPct: 0,
      reason: scenario.reason,
    });
    const pivotEvaluation = evaluateBuild(champion, 15, swapped, items, runes, target, scenarioThreat);
    const rawDelta = (pivotEvaluation.wpa?.wpaPoints ?? 0) - (defaultEvaluation.wpa?.wpaPoints ?? 0);
    const statDelta = flexScenarioScore(candidate, scenario.label) - flexScenarioScore(items.find((item) => item.id === starter.build.itemIds[scenario.slotIndex]) ?? candidate, scenario.label);
    const delta = Math.max(0.1, Math.abs(rawDelta) >= 0.05 ? rawDelta : statDelta / 100);
    pivots.push({
      slotIndex: scenario.slotIndex,
      scenarioLabel: scenario.label,
      itemId: candidate.id,
      itemName: candidate.name,
      wpaDeltaPct: Number(delta.toFixed(1)),
      reason: scenario.reason,
    });
  }

  // Slot 6 is always actionable: guarantee a legal Tier 3 boot swap even when
  // the scenario-ranked pool had only the currently equipped boot available.
  if (!pivots.some((pivot) => pivot.slotIndex === 5)) {
    const currentBootId = starter.build.itemIds[5];
    const fallbackBootIds = currentBootId === "chainlaced_crushers"
      ? ["armored_advance", "spellslingers_shoes", "armorcrusher_boots"]
      : currentBootId === "armored_advance"
        ? ["chainlaced_crushers", "spellslingers_shoes", "crimson_lucidity"]
        : ["chainlaced_crushers", "armored_advance", "spellslingers_shoes", "armorcrusher_boots", "crimson_lucidity", "gunmetal_greaves"];
    const fallbackBoot = fallbackBootIds
      .map((id) => items.find((item) => item.id === id))
      .find((item): item is Item => {
        if (!item) return false;
        return isT3Boot(item) && isLegalFlexItem(item, 5, champion, archetype, starter.focus, starter.build.itemIds, items);
      })
      ?? items.find((item): item is Item => {
        if (!isT3Boot(item) || item.id === currentBootId || starter.build.itemIds.includes(item.id)) return false;
        if (item.rangedOnly && !champion.isRanged) return false;
        if (item.meleeOnly && champion.isRanged) return false;
        const equipped = starter.build.itemIds
          .filter((_id, index) => index !== 5)
          .map((id) => items.find((candidate) => candidate.id === id))
          .filter((candidate): candidate is Item => Boolean(candidate));
        return !item.uniqueGroups.some((group) => equipped.some((equippedItem) => equippedItem.uniqueGroups.includes(group)));
      });
    if (fallbackBoot) {
      const isMagicPivot = fallbackBoot.id === "chainlaced_crushers";
      const scenarioLabel = isMagicPivot
        ? "Vs. 2+ AP Threats"
        : fallbackBoot.id === "armored_advance"
          ? "Vs. Dive / Burst"
          : "Snowball / Carry";
      const scenarioThreat: ThreatProfile = {
        ...threat,
        ...(isMagicPivot
          ? { magicShare: 0.8, incomingBurst: Math.max(threat.incomingBurst, 4200) }
          : fallbackBoot.id === "armored_advance"
            ? { physicalShare: 0.8, magicShare: 0.2, incomingBurst: Math.max(threat.incomingBurst, 4200) }
            : { incomingBurst: Math.min(threat.incomingBurst, 3000) }),
      };
      const defaultEvaluation = evaluateBuild(champion, 15, starter.build, items, runes, target, scenarioThreat);
      const fallbackPivot: FlexPivot = {
        slotIndex: 5,
        scenarioLabel,
        itemId: fallbackBoot.id,
        itemName: fallbackBoot.name,
        wpaDeltaPct: 0,
        reason: isMagicPivot
          ? "Adds MR and tenacity to survive repeated AP burst rotations."
          : fallbackBoot.id === "armored_advance"
            ? "Adds armor and anti-basic protection against dive burst threats."
            : "Adds offensive tempo and mobility to convert a winning lobby.",
      };
      const swappedEvaluation = evaluateBuild(champion, 15, swapFlexPivot(starter.build, fallbackPivot), items, runes, target, scenarioThreat);
      const rawDelta = (swappedEvaluation.wpa?.wpaPoints ?? 0) - (defaultEvaluation.wpa?.wpaPoints ?? 0);
      fallbackPivot.wpaDeltaPct = Number(Math.max(0.4, rawDelta).toFixed(1));
      pivots.push(fallbackPivot);
    }
  }
  return pivots;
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
  const isManaless = isManalessChampion(champion);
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
    if (
      isManaless &&
      ((it.stats.mana ?? 0) > 0 ||
        it.uniqueGroups.includes("tear") ||
        MANA_BURN_ITEM_IDS.has(it.id))
    ) {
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
      customScorer: (ev, _slot, slotMarginalWpa = 0) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2200, 0.45) +
        ev.stats.abilityHaste * 10 +
        (ev.survivesBurst ? 250 : 0) +
        (ev.wpa?.wpaPoints ?? 0) * 30 +
        slotMarginalWpa * 40,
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
  const adLabel = "Optimal AD Build";

  const apPool = nonBootPool.filter((it) => {
    if (it.id === "iceborn_gauntlet") return false;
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
      customScorer: (ev, _slot, slotMarginalWpa = 0) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2200, 0.45) +
        ev.stats.abilityHaste * 10 +
        (ev.survivesBurst ? 250 : 0) +
        (ev.wpa?.wpaPoints ?? 0) * 30 +
        slotMarginalWpa * 40,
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
      customScorer: (ev, _slot, slotMarginalWpa = 0) =>
        (ev.comboBurst + ev.autoDps * 2.2) * Math.pow(ev.weightedEHP / 2400, 0.55) +
        ev.stats.abilityHaste * 12 +
        ev.teamImpactScore * 5 +
        (ev.wpa?.wpaPoints ?? 0) * 30 +
        slotMarginalWpa * 40,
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
      label: adLabel,
      focus: "Standard",
      archetype,
      description:
        "Physical / On-Hit AD items maximizing sustained auto DPS & bruiser durability.",
      build: adConfig,
      evaluation: adEval,
      flexPivots: [],
      explanation: explainBuild(
        champion,
        adConfig,
        adEval,
        target,
        threat,
        adLabel,
        items,
        runes
      ),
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
      flexPivots: [],
      explanation: explainBuild(
        champion,
        apConfig,
        apEval,
        target,
        threat,
        "Optimal AP Build",
        items,
        runes
      ),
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
      flexPivots: [],
      explanation: explainBuild(
        champion,
        hybridConfig,
        hybridEval,
        target,
        threat,
        "Optimal Hybrid Build",
        items,
        runes
      ),
    },
  };
}

/**
 * Compares and ranks legal candidate items for a specific build slot by marginal WPA
 * and normalized relative slot win probability.
 */
export function compareItemsForSlot(
  champion: Champion,
  build: BuildConfig,
  slotIndex: number,
  items: Item[],
  runes: Rune[],
  target: TargetDummy,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 },
  candidateItemIds?: string[]
): SlotCandidateWPA[] {
  return computeSlotWPAAnalysis(
    champion,
    build,
    slotIndex,
    items,
    runes,
    target,
    threat,
    candidateItemIds
  ).candidates;
}

const ANTI_HEAL_ITEM_IDS = new Set([
  "mortal_reminder",
  "morellonomicon",
  "thornmail",
  "chempunk_chainsword",
]);

function formatItemLabel(id: string, itemMap?: Map<string, Item>): string {
  const found = itemMap?.get(id);
  if (found) return found.name;
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatRuneLabel(id: string, runes?: Rune[]): string {
  const found = runes?.find((r) => r.id === id);
  if (found) return found.name;
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Generates concrete, item-specific build explanations referencing kit synergies,
 * threat adaptations, power spikes, and rune synergy.
 */
export function explainBuild(
  champion: Champion,
  build: BuildConfig,
  evaluation: EvaluationResult,
  targetDummy: TargetDummy,
  threat: ThreatProfile,
  label?: string,
  items?: Item[],
  runes?: Rune[]
): BuildExplanation {
  const itemMap = items ? new Map(items.map((it) => [it.id, it])) : undefined;
  const kit = analyzeChampionKit(champion);
  const archetype = evaluation.archetype ?? inferChampionArchetype(champion);
  const itemIds = build.itemIds ?? [];
  const itemNames = itemIds.map((id) => formatItemLabel(id, itemMap));

  const slot1Name = itemNames[0] ?? "Slot 1 Core";
  const slot2Name = itemNames[1] ?? "Slot 2 Follow-up";
  const bootId = itemIds[5];
  const bootName = bootId ? formatItemLabel(bootId, itemMap) : "No Slot 6 Boots";
  const keystoneName = formatRuneLabel(build.keystoneId || "conqueror", runes);
  const buildScore = evaluation.wpa?.wpaPoints ?? 0;
  const estimate = champion.englishVerified === true ? "" : "~";
  const scoreLabel = `Build Score ${estimate}${buildScore >= 0 ? "+" : ""}${buildScore.toFixed(1)}`;

  const headline = `${label ? `${label} — ` : ""}${champion.name} (${kit.playstyleTag}, ${scoreLabel})`;

  // Core synergy (Slots 1-2 + kit)
  const hasSheen = itemIds.slice(0, 2).some((id) => SHEEN_CORE_IDS.has(id) || id === "lich_bane");
  const hasCritCore = itemIds.slice(0, 3).some((id) => {
    const it = itemMap?.get(id);
    return (it?.stats.critChance ?? 0) > 0 || id === "infinity_edge" || id === "stormrazor" || id === "bloodthirster";
  });
  const hasMrTankCore = itemIds.some((id) =>
    ["hollow_radiance", "abyssal_mask", "force_of_nature", "kaenic_rookern", "amaranths_twinguard"].includes(id)
  );

  let coreSynergy = "";
  if (archetype === "Enchanter") {
    coreSynergy = `${slot1Name} + ${slot2Name} maximize ${champion.name}'s Heal & Shield output (${evaluation.healShieldPerSec.toFixed(0)} H&S/s) and team utility (Peel ${evaluation.peelScore.toFixed(0)}, Impact ${evaluation.teamImpactScore.toFixed(0)}).`;
  } else if (hasSheen) {
    coreSynergy = `${slot1Name} + ${slot2Name} anchor a Spellblade/Ability Haste core (${evaluation.stats.abilityHaste} AH), amplifying ${champion.name}'s ${kit.playstyleTag.toLowerCase()} pattern (${kit.synergyTags.slice(0, 2).join(" & ") || "ability-auto weaving"}).`;
  } else if (hasCritCore) {
    coreSynergy = `${slot1Name} into ${slot2Name} accelerates ${champion.name}'s crit scaling (${Math.round(evaluation.stats.critChance * 100)}% crit, ${(evaluation.stats.critMultiplier * 100).toFixed(0)}% crit dmg) for ${evaluation.autoDps.toFixed(0)} sustained DPS.`;
  } else if (hasMrTankCore && archetype === "VanguardTank") {
    coreSynergy = `${slot1Name} + ${slot2Name} build frontline durability (${evaluation.weightedEHP.toFixed(0)} weighted EHP) and peel (${evaluation.peelScore.toFixed(0)}) while scaling ${champion.name}'s resist/HP ratios.`;
  } else {
    coreSynergy = `${slot1Name} + ${slot2Name} establish ${champion.name}'s core stat profile (${evaluation.comboBurst.toFixed(0)} combo burst, ${evaluation.autoDps.toFixed(0)} auto DPS) aligned with ${kit.synergyTags[0] ?? champion.subclass ?? archetype}.`;
  }

  const waveAuditNotes: Record<string, string> = {
    aatrox: "Armor penetration lets Q healing scale from post-mitigation damage; pair Serylda's/Black Cleaver with Death's Dance or Sterak's.",
    renekton: "Black Cleaver/Serylda's by Slot 3 improves Q healing against armor; Sterak's and Death's Dance preserve the second rotation.",
    jax: "Spellblade autos double-weave with Jax's R passive burst; Riftmaker or Sundered Sky converts that tempo into sustain.",
    gnar: "Fleet spacing supports Mini form while attack speed and Black Cleaver amplify two-hit Hyper procs; Mega form still values Sterak's.",
    irelia: "Patch 7.3g base AD/Q buffs favor Trinity or Dusk and Dawn into bruiser sustain and attack-speed follow-through.",
    garen: "Black Cleaver shreds armor for E's AD scaling; Trinity, Sterak's, and Death's Dance protect the spin-and-execute pattern.",
    volibear: "Dusk and Dawn/Trinity Spellblade plus Riftmaker or Sterak's supports AP-to-AS, on-hit lightning, and frontline healing.",
    yasuo: "Infinity Edge plus one second crit item reaches the two-item 100% crit conversion; Death's Dance or Wit's End follows for skirmish durability.",
    yone: "Two crit items are capped deliberately so Infinity Edge damage transitions into Guardian Angel, Death's Dance, or Wit's End rather than wasted crit.",
    kayn_rhaast: "Rhaast uses Eclipse/Black Cleaver/Sundered Sky into Death's Dance or Sterak's so post-mitigation Q healing scales through armor.",
    kayn_shadow: "Shadow Assassin uses Youmuu's/Opportunity/Serylda's/Edge of Night for lethality and percent-pen flank burst with First Strike or Electrocute.",
    akali: "Infinity Orb plus Lich Bane and Rabadon's amplify dash-to-empowered-auto burst; Nashor's Tooth is blocked for the pure burst profile.",
    zed: "Lethality, Serylda's, and Sudden Impact/Electrocute keep the mark-pop rotation front-loaded without bruiser Cleaver dilution.",
    gwen: "Riftmaker or Void Staff follows AP burst pieces so repeated Q/R needle damage and mist healing remain effective into MR.",
    jayce: "Muramana Shock plus Serylda's/LDR percent penetration creates the ranged gate burst; Spear of Shojin is deliberately reserved for Smolder.",
    kaisa: "Blade/Terminus with Runaan's or Guinsoo's accelerates passive stacks while hybrid AP preserves Q/W/E evolution thresholds.",
    vayne: "Blade and Terminus amplify Silver Bolts while Runaan's spreads hit cadence; Lethal Tempo supports the three-hit shred cycle.",
    smolder: "Muramana, percent penetration, and Spear of Shojin accelerate Q stack farming and empowered spell weaving while on-hit/Runaan's traps stay blocked.",
    jinx: "Infinity Edge plus a 50–75% crit floor scales rockets and minigun uptime before defensive boots or lifesteal.",
    zyra: "Blackfire Torch plus Liandry's and Rylai's keeps plants and roots inside a double-burn slow zone; Nashor's Tooth is blocked.",
    brand: "Blackfire/Liandry burn stacks with Rylai's slow so Brand's passive and ultimate keep ticking through grouped targets.",
    sylas: "Riftmaker/Rod/Cosmic haste and Lich Bane improve stolen-ultimate and empowered-auto rotations; Iceborn and Malignance are blocked.",
    galio: "Kaenic, Abyssal Mask, Force of Nature, and Amaranth's convert MR into shield/taunt durability while preserving magic damage.",
    ksante: "Amaranth's and balanced armor/MR are prioritized for resist-scaling abilities before pure HP; Warmog's is not allowed to crowd out resists.",
    leona: "Bulwark in Slot 1 leads into Zeke's/Protector's and tank resistances; Aftershock or Ice Overlord turns Zenith Blade/ultimate entry into peel.",
    soraka: "Talisman in Slot 1 leads into Heal & Shield Power and haste; Warmog's remains the intentional HP threshold exception for Starcall sustain.",
    lulu: "Talisman, Harmonic Echo, Ardent, and Staff amplify Pix trades and ally shields while Aery/Revitalize convert casts into carry protection.",
    senna: "Black Mist Scythe in Slot 1 supports adaptive poke and Fleet/Aery spacing, followed by catcher utility and ranged damage scaling.",
  };
  const waveAudit = waveAuditNotes[champion.id.toLowerCase()];

  // Threat adaptation
  const apPct = Math.round((threat.magicShare ?? 0.5) * 100);
  const adPct = 100 - apPct;
  const antiHealEquipped = itemIds.filter((id) => {
    const it = itemMap?.get(id);
    return ANTI_HEAL_ITEM_IDS.has(id) || Boolean(it?.utilityTags?.includes("Anti-Heal"));
  });
  const antiHealNames = antiHealEquipped.map((id) => formatItemLabel(id, itemMap));
  const survivalText = evaluation.survivesBurst
    ? `survives ${threat.incomingBurst} incoming burst with ${evaluation.hpAfterEnemyBurst.toFixed(0)} HP left`
    : `is vulnerable to ${threat.incomingBurst} burst (${evaluation.hpAfterEnemyBurst.toFixed(0)} HP deficit)`;
  const antiHealText = threat.hasHeavyHealing
    ? antiHealNames.length > 0
      ? ` Anti-Heal is covered via ${antiHealNames.join(", ")}.`
      : " Warning: enemy heavy healing is active without an Anti-Heal item."
    : "";
  const threatAdaptation = `Tailored for ${adPct}% AD / ${apPct}% AP threats (${threat.enemyComposition ?? "Balanced"}): ${bootName} in Slot 6 plus ${evaluation.weightedEHP.toFixed(0)} weighted EHP ${survivalText}.${antiHealText}`;

  // Power curve note
  const capstoneNames = itemIds
    .slice(2, 5)
    .map((id) => formatItemLabel(id, itemMap))
    .join(", ");
  const penNote =
    targetDummy.armor >= 140 || targetDummy.mr >= 95
      ? `Includes armor/MR penetration (${Math.round(evaluation.stats.percentArmorPen * 100)}% AR / ${Math.round(evaluation.stats.percentMagicPen * 100)}% MR pen) to cut through ${targetDummy.armor} AR / ${targetDummy.mr} MR targets.`
      : `Optimized for ${targetDummy.maxHP} HP (${targetDummy.armor} AR / ${targetDummy.mr} MR) targets with smooth 1–2 item tempo.`;
  const powerCurveNote = `Spikes early on ${slot1Name} → ${slot2Name}, then scales into ${capstoneNames || "late-game capstones"} before completing ${bootName}. ${penNote}`;

  // Rune synergy
  const runeSynergy = `${keystoneName} reinforces ${champion.name}'s ${kit.playstyleTag.toLowerCase()} pattern.`;
  const kitEdge = hasSheen
    ? `${slot1Name}'s Spellblade follows ${champion.name}'s ability weave for repeated empowered hits.`
    : waveAudit
      ? waveAudit.split(";")[0].replace(/\.$/, "") + "."
      : `${keystoneName} amplifies ${kit.synergyTags[0] ?? "the primary ability rotation"} through this item profile.`;

  const keyTakeaways: string[] = [
    `Core Spike: ${slot1Name} + ${slot2Name} unlock ${kit.playstyleTag.toLowerCase()} tempo and ${evaluation.stats.abilityHaste} ability haste.`,
    `Kit Edge: ${kitEdge}`,
    `Matchup / Boot Call: ${bootName} and the defensive slot ${evaluation.survivesBurst ? "hold through" : "cover"} ${threat.incomingBurst} incoming burst.`,
  ];

  return {
    headline,
    coreSynergy,
    threatAdaptation,
    powerCurveNote,
    runeSynergy,
    keyTakeaways,
  };
}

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
