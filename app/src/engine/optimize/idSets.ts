import { analyzeChampionKit } from "../calculator";
import { getCombatSubclass } from "../taxonomy";
import type { Champion, ChampionArchetype, ChampionKitAnalysis, DraftRole, Item } from "../types";
import type { StrategyFocus } from "./strategyTypes";

export const ENCHANTER_SUPPORT_IDS = new Set([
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

export function isKitHybridCandidate(champion: Champion, item: Item): boolean {
  return KIT_HYBRID_ITEM_IDS.has(item.id) &&
    (item.id !== "nashors_tooth" || NASHORS_HYBRID_IDS.has(champion.id.toLowerCase()));
}

export function isSupportChampion(champion: Champion, archetype: ChampionArchetype): boolean {
  return (
    archetype === "Enchanter" ||
    champion.championClass === "Controller" ||
    SUPPORT_CHAMPION_IDS.has(champion.id.toLowerCase())
  );
}

export function supportQuestItemId(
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

export const PURE_AP_GLASS_CANNON_IDS = new Set([
  "void_staff",
  "infinity_orb",
  "rabadons_deathcap",
  "riftmaker",
]);

export const EARLY_TRAP_SLOT_1_IDS = new Set([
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

export const TRUE_SLOT_1_SPIKE_IDS = new Set([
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

export const PHYSICAL_ONLY_PEN_IDS = new Set([
  "black_cleaver",
  "seryldas_grudge",
  "lord_dominiks_regards",
  "mortal_reminder",
  "armorcrusher_boots",
]);

export const AP_SCALING_CORE_IDS = new Set([
  "riftmaker",
  "rabadons_deathcap",
  "void_staff",
  "cryptbloom",
  "bloodletters_curse",
]);

export const DEDICATED_DEFENSIVE_IDS = new Set([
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

export const AP_DEFENSIVE_RESISTS_IDS = new Set([
  "amaranths_twinguard",
  "rylais_crystal_scepter",
  "crystalline_reflector",
  "banshees_veil",
  "zhonyas_hourglass",
]);

export const AP_BATTLEMAGE_ICEBORN_BLOCKED_IDS = new Set([
  "lillia",
  "swain",
  "brand",
  "rumble",
  "zyra",
  "morgana",
  "aurelion_sol",
  "aurelionsol",
]);

export const T3_BOOT_IDS = new Set([
  "chainlaced_crushers",
  "armored_advance",
  "gunmetal_greaves",
  "armorcrusher_boots",
  "immortal_treads",
  "crimson_lucidity",
  "spellslingers_shoes",
]);

export const PURE_PCT_PEN_IDS = new Set([
  "terminus",
  "lord_dominiks_regards",
  "mortal_reminder",
  "seryldas_grudge",
  "void_staff",
  "cryptbloom",
]);

export const SHEEN_CORE_IDS = new Set([
  "dusk_and_dawn",
  "trinity_force",
  "divine_sunderer",
  "iceborn_gauntlet",
]);

export const BRUISER_SLOT_1_2_CORE_IDS = new Set([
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

export const PURE_TANK_ARMOR_IDS = new Set([
  "iceborn_gauntlet",
  "thornmail",
  "randuins_omen",
  "frozen_heart",
  "sunfire_aegis",
  "hollow_radiance",
  "heartsteel",
  "dawnshroud",
]);

export const PURE_LETHALITY_IDS = new Set([
  "serpents_fang",
  "duskblade_of_draktharr",
  "youmuus_ghostblade",
  "edge_of_night",
  "hubris",
  "the_collector",
]);

export const ARMOR_PEN_SHRED_IDS = new Set([
  "black_cleaver",
  "mortal_reminder",
  "lord_dominiks_regards",
  "seryldas_grudge",
  "terminus",
]);

export const JUGGERNAUT_FORBIDDEN_ITEM_IDS = new Set([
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

export const JUGGERNAUT_FORBIDDEN_BOOT_IDS = new Set([
  "armorcrusher_boots",
  "boots_of_dynamism",
  "gunmetal_greaves",
  "berserkers_greaves",
]);

export const DEFENSIVE_BOOT_IDS = new Set([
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

export const MELEE_BRUISER_SNOWBALL_BOOT_IDS = new Set([
  "immortal_treads",
  "armorcrusher_boots",
  "spellslingers_shoes",
  "crimson_lucidity",
]);

export function isSnowballBootMode(focus: StrategyFocus | string): boolean {
  return focus === "Burst" || focus === "SustainedDPS" || focus === "DPS";
}

export function isMeleeBruiserFighterOrTank(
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

export const JUGGERNAUT_PRIORITY_IDS = new Set([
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

export const DIVER_PRIORITY_IDS = new Set([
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

export const CRIT_SKIRMISHER_IDS = new Set([
  "yasuo",
  "yone",
  "tryndamere",
  "nilah",
]);

export const BURST_MAGE_PRIORITY_IDS = new Set([
  "ludens_echo",
  "malignance",
  "infinity_orb",
  "horizon_focus",
  "rabadons_deathcap",
  "void_staff",
]);

export const MELEE_AP_ASSASSIN_IDS = new Set([
  "akali",
  "katarina",
  "evelynn",
  "fizz",
  "ekko",
  "kassadin",
]);

export const AP_ASSASSIN_COSMIC_BLOCKED_IDS = new Set([
  "akali",
  "katarina",
  "evelynn",
]);

export const AP_ASSASSIN_LICH_BANE_IDS = new Set([
  "evelynn",
  "fizz",
  "ekko",
  "akali",
]);

export const AP_ASSASSIN_RIFTMAKER_IDS = new Set([
  "akali",
  "katarina",
]);

export const AP_ASSASSIN_PRIORITY_IDS = new Set([
  "infinity_orb",
  "lich_bane",
  "rabadons_deathcap",
  "void_staff",
]);

export const WAVE2_DOUBLE_CRIT_IDS = new Set([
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

export const WAVE2_DOUBLE_CRIT_SURVIVAL_IDS = new Set([
  "deaths_dance",
  "guardian_angel",
  "wits_end",
  "maw_of_malmortius",
]);

export const KAYN_RHAAST_CORE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "sundered_sky",
  "deaths_dance",
  "steraks_gage",
]);

export const KAYN_SHADOW_CORE_IDS = new Set([
  "youmuus_ghostblade",
  "opportunity",
  "seryldas_grudge",
  "edge_of_night",
  "guardian_angel",
]);

export const WAVE2_AD_ASSASSIN_CORE_IDS = new Set([
  "youmuus_ghostblade",
  "duskblade_of_draktharr",
  "opportunity",
  "seryldas_grudge",
  "edge_of_night",
  "guardian_angel",
]);

export const WAVE2_SUSTAINED_AP_IDS = new Set(["gwen", "lillia", "diana"]);

export function isApBurstAssassin(
  champion?: Champion,
  kit?: ChampionKitAnalysis
): boolean {
  if (!champion) return false;
  const cid = champion.id.toLowerCase();
  if (MELEE_AP_ASSASSIN_IDS.has(cid) || cid === "leblanc") return true;
  const resolvedKit = kit ?? analyzeChampionKit(champion);
  return resolvedKit.playstyleTag === "AP Burst Assassin";
}

export const ON_HIT_MARKSMAN_IDS = new Set([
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

export const PURE_CRIT_BLOCKED_ONHIT_IDS = new Set([
  "guinsoos_rageblade",
  "wits_end",
  "nashors_tooth",
  "terminus",
]);

export const PURE_CRIT_BORK_ALLOWED_IDS = new Set([
  "ashe",
  "twitch",
  "lucian",
]);

export const PURE_CRIT_ANCHOR_PRIORITY_IDS = new Set([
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

export const ON_HIT_MARKSMAN_CORE_IDS = new Set([
  "blade_of_the_ruined_king",
  "terminus",
  "guinsoos_rageblade",
  "wits_end",
  "nashors_tooth",
  "runaans_hurricane",
  "kraken_slayer",
]);

export const GALIO_MR_AP_TANK_PRIORITY_IDS = new Set([
  "hollow_radiance",
  "abyssal_mask",
  "amaranths_twinguard",
  "force_of_nature",
  "rod_of_ages",
  "riftmaker",
  "gargoyle_stoneplate",
  "chainlaced_crushers",
]);

export const GALIO_PURE_ARMOR_PENALTY_IDS = new Set([
  "frozen_heart",
  "randuins_omen",
  "dead_mans_plate",
]);

export const SYLAS_PRIORITY_IDS = new Set([
  "lich_bane",
  "dusk_and_dawn",
  "riftmaker",
  "rabadons_deathcap",
  "cosmic_drive",
  "void_staff",
  "zhonyas_hourglass",
  "amaranths_twinguard",
]);

export const MARKSMAN_AUTO_PRIORITY_IDS = new Set([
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

export const MARKSMAN_AUTO_BRUISER_PENALTY_IDS = new Set([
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

export const DOUBLE_CRIT_PRIORITY_IDS = new Set([
  "blade_of_the_ruined_king",
  "immortal_shieldbow",
  "bloodthirster",
  "infinity_edge",
  "deaths_dance",
  "wits_end",
]);

export function isDoubleCritChampion(champion: Champion): boolean {
  const cid = champion.id.toLowerCase();
  return (
    cid === "yasuo" ||
    cid === "yone" ||
    Boolean(champion.passive?.mechanics?.doubleCritChance)
  );
}

export const CRIT_DUELIST_ITEM_IDS = new Set([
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

export const ONHIT_SKIRMISHER_PRIORITY_IDS = new Set([
  "trinity_force",
  "dusk_and_dawn",
  "blade_of_the_ruined_king",
  "riftmaker",
  "nashors_tooth",
  "terminus",
  "deaths_dance",
]);

export const RESIST_DAMAGE_ITEM_IDS = new Set([
  "iceborn_gauntlet",
  "amaranths_twinguard",
  "dawnshroud",
  "thornmail",
  "abyssal_mask",
  "sunfire_aegis",
  "hollow_radiance",
]);

export const BURN_DOT_PRIORITY_CHAMPION_IDS = new Set([
  "brand",
  "mordekaiser",
  "lillia",
  "rumble",
  "swain",
  "singed",
  "teemo",
  "amumu",
]);

export const IMMOLATE_TANK_IDS = new Set([
  "amumu",
  "ornn",
  "sion",
  "shen",
]);

export const MANA_BURN_ITEM_IDS = new Set([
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

export function isManalessChampion(champion: Champion): boolean {
  return (
    (champion.stats.mana.base <= 100 && champion.stats.mana.perLevel === 0) ||
    MANALESS_CHAMPION_IDS.has(champion.id.toLowerCase())
  );
}

export const ZERO_RESIST_PURE_HP_IDS = new Set([
  "warmogs_armor",
  "heartsteel",
]);

export const RESIST_HASTE_TANK_PRIORITY_IDS = new Set([
  "iceborn_gauntlet",
  "unending_despair",
  "amaranths_twinguard",
  "thornmail",
  "randuins_omen",
  "kaenic_rookern",
  "force_of_nature",
]);

export const SPELL_WEAVING_CRIT_PRIORITY_IDS = new Set([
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

export const SMOLDER_FORBIDDEN_ITEM_IDS = new Set([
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

export const WAVE3_ON_HIT_CORE_IDS = new Set([
  "blade_of_the_ruined_king",
  "terminus",
  "runaans_hurricane",
  "guinsoos_rageblade",
  "wits_end",
  "riftmaker",
]);

export const WAVE3_CRIT_CORE_IDS = new Set([
  "infinity_edge",
  "bloodthirster",
  "mortal_reminder",
  "lord_dominiks_regards",
  "runaans_hurricane",
  "rapid_firecannon",
  "essence_reaver",
  "the_collector",
]);

export const WAVE4_BURN_ZONE_IDS = new Set([
  "zyra", "brand", "morgana", "rumble", "aurelion_sol", "heimerdinger",
]);

export const WAVE4_BATTLEMAGE_IDS = new Set([
  "vladimir", "swain", "ryze", "sylas", "lissandra",
]);

export const WAVE4_BURST_MAGE_IDS = new Set([
  "orianna", "viktor", "syndra", "ahri", "vex", "zoe", "lux", "annie",
  "veigar", "ziggs", "velkoz", "aurora", "hwei", "mel", "norra",
]);

export const WAVE4_BURN_CORE_IDS = new Set([
  "blackfire_torch", "liandrys_torment", "rylais_crystal_scepter",
  "rabadons_deathcap", "void_staff",
]);

export const WAVE4_BATTLEMAGE_CORE_IDS = new Set([
  "riftmaker", "rod_of_ages", "cosmic_drive", "lich_bane", "rabadons_deathcap",
  "void_staff", "bloodletters_curse", "spirit_visage",
]);

export const WAVE4_BURST_CORE_IDS = new Set([
  "ludens_echo", "malignance", "infinity_orb", "rabadons_deathcap", "void_staff",
  "spellslingers_shoes",
]);

export const WAVE5_TANK_CORE_IDS = new Set([
  "heartsteel", "sunfire_aegis", "iceborn_gauntlet", "amaranths_twinguard",
  "unending_despair", "thornmail", "randuins_omen", "kaenic_rookern", "force_of_nature",
]);

export const WAVE5_SUPPORT_CORE_IDS = new Set([
  "zekes_convergence", "protectors_vow", "thornmail", "amaranths_twinguard",
]);

export const WAVE6_ENCHANTER_CORE_IDS = new Set([
  "harmonic_echo", "ardent_censer", "staff_of_flowing_waters", "redemption",
  "imperial_mandate", "echoes_of_helia",
]);

export const WAVE6_ENCHANTER_IDS = new Set([
  "yuumi", "lulu", "soraka", "nami", "sona", "karma", "janna", "milio", "seraphine",
]);

export const WAVE5_TANK_SUPPORT_IDS = new Set([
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

export const WAVE1_DRAIN_BRUISER_IDS = new Set([
  "aatrox", "renekton", "olaf", "warwick", "ambessa", "riven",
]);

export const WAVE1_HYBRID_DIVER_IDS = new Set(["jax", "volibear", "camille", "irelia"]);

export const WAVE1_ON_HIT_BRUISER_IDS = new Set(["gnar", "shyvana", "xin_zhao"]);

export const WAVE1_GRASP_IDS = new Set(["darius", "sett", "garen", "urgot"]);

export const WAVE1_ARMOR_PEN_CORE_IDS = new Set(["seryldas_grudge", "black_cleaver"]);

export const WAVE1_SURVIVABILITY_IDS = new Set([
  "sundered_sky", "deaths_dance", "steraks_gage", "maw_of_malmortius",
]);

const RESIST_SCALING_WARDEN_IDS = new Set([
  "ksante",
  "k_sante",
  "ornn",
  "rammus",
  "malphite",
]);

export const AP_ONLY_PEN_IDS = new Set([
  "void_staff",
  "cryptbloom",
  "bloodletters_curse",
  "spellslingers_shoes",
]);

export const AD_ARTILLERY_FORBIDDEN_ITEM_IDS = new Set([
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

export const AD_ARTILLERY_UNLOCKED_ITEM_IDS = new Set([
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

export const AD_ARTILLERY_SIGNATURE_IDS = new Set([
  "eclipse",
  "youmuus_ghostblade",
  "muramana",
  "seryldas_grudge",
  "spear_of_shojin",
]);

export const AD_ARTILLERY_SLOT1_IDS = new Set([
  "eclipse",
  "youmuus_ghostblade",
]);

export const AD_ARTILLERY_SURVIVE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "sundered_sky",
  "deaths_dance",
  "maw_of_malmortius",
  "edge_of_night",
  "spear_of_shojin",
  "guardian_angel",
]);

export function isAdArtilleryCaster(
  champion: Champion,
  kit?: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  if (cid === "jayce") return true;
  const resolvedKit = kit ?? analyzeChampionKit(champion);
  return resolvedKit.playstyleTag === "Artillery AD Caster / Lethality-Crit";
}

export function isSpellWeavingCritCaster(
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

export function isAdComboCasterDiver(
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

export function isResistScalingWarden(
  champion: Champion,
  kit: ChampionKitAnalysis
): boolean {
  const cid = champion.id.toLowerCase();
  return (
    RESIST_SCALING_WARDEN_IDS.has(cid) ||
    (kit.resistScalingWeight >= 0.7 && kit.hpScalingWeight === 0)
  );
}

export const AD_COMBO_DIVER_CORE_IDS = new Set([
  "eclipse",
  "black_cleaver",
  "spear_of_shojin",
  "sundered_sky",
  "steraks_gage",
  "deaths_dance",
]);

export const AD_COMBO_DIVER_SLOT1_IDS = new Set([
  "eclipse",
  "black_cleaver",
]);

export const GRIEVOUS_WOUNDS_IDS = new Set([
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

export function hasBonusResistAbilityScaling(champion: Champion): boolean {
  if (BONUS_RESIST_SCALING_CHAMPION_IDS.has(champion.id.toLowerCase())) {
    return true;
  }
  return champion.abilities.some(
    (ab) => (ab.scaling.bonusArmor ?? 0) > 0 || (ab.scaling.bonusMR ?? 0) > 0
  );
}

export function isBruiserSkirmisherOrWarden(champion: Champion): boolean {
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
