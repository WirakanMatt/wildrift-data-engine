import type {
  Ability,
  BuildConfig,
  Champion,
  ChampionArchetype,
  ChampionKitAnalysis,
  ComputedStats,
  EvaluationResult,
  Item,
  LevelStatRow,
  Rune,
  SimulatedWPASummary,
  SlotCandidateWPA,
  SlotWPABreakdown,
  TargetDummy,
  ThreatProfile,
  LanePurchasePlan,
  BuildPurchaseStep,
  MatchupAdvantage,
  LiveGameState,
  WPAVerdictTag,
} from "./types";
import { getCombatSubclass, getSubclassMatchup } from "./taxonomy";
import type { CalibrationProfile } from "./matchLog";

export type { ChampionArchetype };

export type LaneScenarioCode = LanePurchasePlan["scenarioCode"];

const COUNTERED_MELEE_IDS = new Set(["ambessa", "renekton", "jax", "riven", "camille", "irelia"]);
const ARMOR_STACKING_JUGGERNAUT_IDS = new Set(["garen", "darius", "sett", "mordekaiser"]);
const AD_ASSASSIN_BOOT_IDS = new Set(["jayce", "zed", "talon", "khazix", "kha_zix", "kayn_shadow"]);
const AD_BRUISER_BOOT_IDS = new Set(["ambessa", "renekton", "riven", "aatrox", "lee_sin"]);
const AUTO_ATTACK_BOOT_IDS = new Set(["jax", "fiora", "vayne", "jinx", "kaisa", "kai_sa", "yasuo", "yone"]);
const AP_BOOT_IDS = new Set(["syndra", "ahri", "lux", "ekko", "diana", "gwen"]);

export function predictLaneMatchup(champion: Champion, enemyLaner: Champion | null): { edge: MatchupAdvantage; reason: string } {
  if (!enemyLaner) return { edge: "Even", reason: "No lane opponent selected; using the neutral curve." };
  const weight = getSubclassMatchup(champion, enemyLaner).weight;
  const edge = weight > 0.08 ? "Advantaged" : weight < -0.08 ? "Countered" : "Even";
  const reason = edge === "Countered"
    ? `${enemyLaner.name}'s ${enemyLaner.subclass ?? "lane profile"} punishes ${champion.name}'s trade pattern.`
    : edge === "Advantaged"
      ? `${champion.name}'s ${champion.subclass ?? "lane profile"} converts favorable trades into pressure.`
      : "Both kits have comparable trade windows; execution and wave state decide the lane.";
  return { edge, reason };
}

function normalizedLiveState(state?: LiveGameState): "EvenOrAhead" | "Behind" {
  return state === "Behind" ? "Behind" : "EvenOrAhead";
}

export function selectLaneBootId(
  champion: Champion,
  enemyLaner: Champion | null,
  matchupEdge: MatchupAdvantage,
  liveGameState: LiveGameState = "EvenOrAhead",
  threat?: ThreatProfile
): string {
  const cid = champion.id.toLowerCase();
  const enemyMagicShare = enemyLaner?.damageProfile?.magic ?? threat?.enemyLaner?.magicShare ?? threat?.magicShare ?? 0.5;
  const enemyPhysicalShare = enemyLaner?.damageProfile?.physical ?? (1 - enemyMagicShare);
  const physical = enemyPhysicalShare >= 0.55 || enemyMagicShare < 0.42;
  const magic = enemyMagicShare >= 0.55 || enemyMagicShare >= 0.58;
  const heavyCc = (threat?.incomingBurst ?? 0) >= 3800 || threat?.enemyComposition === "DiveAssassin";
  const defensive = physical ? "armored_advance" : magic ? "chainlaced_crushers" : heavyCc ? "chainlaced_crushers" : "armored_advance";
  if (normalizedLiveState(liveGameState) === "Behind" || matchupEdge === "Countered") return defensive;
  if (AD_ASSASSIN_BOOT_IDS.has(cid)) return "armorcrusher_boots";
  if (AD_BRUISER_BOOT_IDS.has(cid)) return "immortal_treads";
  if (AUTO_ATTACK_BOOT_IDS.has(cid)) return "gunmetal_greaves";
  if (AP_BOOT_IDS.has(cid) || inferChampionArchetype(champion) === "APMage" || inferChampionArchetype(champion) === "APBruiser") return "spellslingers_shoes";
  return defensive;
}

export function getLaneScenarioCode(
  matchupEdge: MatchupAdvantage,
  liveGameState: LiveGameState = "EvenOrAhead"
): LaneScenarioCode {
  const normalized = normalizedLiveState(liveGameState);
  if (matchupEdge === "Even") return "EVEN_MATCHUP";
  return `${matchupEdge.toUpperCase()}_${normalized === "Behind" ? "BEHIND" : "AHEAD"}` as LaneScenarioCode;
}

// Empirical calibration anchors are intentionally role-aware: frontline tanks
// create damage through rotations and space, while enchanters create most of
// their value through healing/shielding rather than raw damage.
export const ENGINE_20M_DAMAGE_BASELINES = {
  Marksman: 37000,
  Mage: 33000,
  Fighter: 30000,
  Slayer: 32000,
  Tank: 26000,
  Enchanter: 9000,
  Catcher: 16000,
} as const;

const BASE_CRIT_MULTIPLIER = 2.0;
const CRIT_DAMAGE_MODIFIERS: Record<string, number> = { jhin: 0.8, senna: 0.9, yasuo: 0.9, yone: 0.9 };

function stackTimeUptime(champion: Champion, attackSpeed: number): number {
  const id = champion.id.toLowerCase();
  if (["garen", "renekton", "jax", "volibear"].includes(id)) return 0.9;
  const cadence = Math.min(1, Math.max(0, (attackSpeed - 0.55) / 1.35));
  const base = champion.subclass === "Marksman" || champion.subclass === "Skirmisher" ? 0.58 : 0.45;
  return Math.min(0.9, Math.max(0.45, base + cadence * 0.25));
}

const ENCHANTER_IDS = new Set([
  "yuumi",
  "lulu",
  "nami",
  "soraka",
  "janna",
  "sona",
  "milio",
  "karma",
  "seraphine",
  "renata_glasc",
  "renata",
  "senna",
  "bard",
]);

const VANGUARD_TANK_IDS = new Set([
  "alistar",
  "braum",
  "leona",
  "nautilus",
  "thresh",
  "rakan",
  "maokai",
  "ornn",
  "malphite",
  "shen",
  "amumu",
  "blitzcrank",
  "galio",
  "poppy",
  "sion",
  "tahm_kench",
  "rell",
  "dr_mundo",
  "zac",
  "sejuani",
  "cho_gath",
  "chogath",
  "k_sante",
  "ksante",
  "rammu",
  "rammus",
  "skarner",
  "taric",
]);

const AP_BRUISER_IDS = new Set([
  "mordekaiser",
  "gwen",
  "diana",
  "lillia",
  "rumble",
  "swain",
  "vladimir",
  "singed",
  "sylas",
  "ekko",
  "gragas",
  "shyvana",
  "kayle",
  "teemo",
]);

const AD_ASSASSIN_IDS = new Set([
  "zed",
  "talon",
  "khazix",
  "kha_zix",
  "rengar",
  "kayn",
  "kayn_shadow",
  "pyke",
  "qiyana",
  "pantheon",
  "jayce",
  "naafiri",
  "akshan",
]);

const CRIT_MARKSMAN_IDS = new Set([
  "jinx",
  "caitlyn",
  "jhin",
  "kaisa",
  "kai_sa",
  "vayne",
  "draven",
  "tristana",
  "lucian",
  "xayah",
  "sivir",
  "ashe",
  "miss_fortune",
  "samira",
  "nilah",
  "zeri",
  "twitch",
  "varus",
  "kalista",
  "ezreal",
  "corki",
  "kindred",
  "graves",
  "yasuo",
  "yone",
  "tryndamere",
  "master_yi",
]);

const AP_ASSASSIN_IDS = new Set([
  "akali",
  "evelynn",
  "fizz",
  "kassadin",
  "katarina",
  "nidalee",
]);

const AP_BURST_ASSASSIN_IDS = new Set([
  "akali",
  "katarina",
  "evelynn",
  "fizz",
  "ekko",
  "kassadin",
  "leblanc",
]);

export const HYBRID_CHAMPION_IDS = new Set([
  "volibear",
  "jax",
  "shyvana",
  "warwick",
  "udyr",
  "kayle",
  "kaisa",
  "kai_sa",
  "varus",
  "ezreal",
  "katarina",
  "akali",
  "corki",
  "teemo",
  "malphite",
  "amumu",
  "cho_gath",
  "chogath",
  "gragas",
  "shen",
  "galio",
  "twisted_fate",
  "twitch",
  "nasus",
  "nunu",
  "nunu_willump",
  "xin_zhao",
]);

export function isHybridChampion(champion: Champion): boolean {
  return HYBRID_CHAMPION_IDS.has(champion.id.toLowerCase());
}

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

export function generateLanePurchasePlan(
  champion: Champion,
  enemyLaner: Champion | null,
  build: BuildConfig,
  items: Item[],
  threat: ThreatProfile
): LanePurchasePlan {
  const matchupEdge: MatchupAdvantage = threat.matchupEdge ?? predictLaneMatchup(champion, enemyLaner).edge;
  const liveState: LiveGameState = threat.liveGameState ?? "EvenOrAhead";
  const scenarioCode = getLaneScenarioCode(matchupEdge, liveState);
  const behind = normalizedLiveState(liveState) === "Behind";
  const enemyMagic = Boolean(enemyLaner?.championClass === "Mage" || (enemyLaner?.damageProfile?.magic ?? 0) > 0.55 || (threat.enemyLaner?.magicShare ?? 0) > 0.55);
  const archetype = inferChampionArchetype(champion);
  const levelFour = aggregateStats(champion, 4, [], undefined, 0);
  const physicalWeight = enemyMagic ? 0.25 : 0.75;
  const magicWeight = 1 - physicalWeight;
  const baseEhp = levelFour.maxHP * (1 + (physicalWeight * levelFour.armor + magicWeight * levelFour.mr) / 100);
  const resistEhp = levelFour.maxHP * (1 + (physicalWeight * levelFour.armor + magicWeight * (levelFour.mr + 20)) / 100);
  const hpEhpGain = (150 * (1 + (physicalWeight * levelFour.armor + magicWeight * levelFour.mr) / 100) / Math.max(1, baseEhp)) * 100;
  const mantleGain = (resistEhp / Math.max(1, baseEhp) - 1) * 100;
  const offensiveBase = Math.max(220, levelFour.totalAD * 0.65 + (archetype === "APMage" ? 80 : 0));
  const adDamageGain = 12 / offensiveBase * 100;
  const apDamageGain = 25 / offensiveBase * 100;
  const defensiveName = enemyMagic ? "Null-Magic Mantle" : "Health Crystal";
  const defensiveEhpGain = enemyMagic ? mantleGain : hpEhpGain;
  const defensiveDamageGain = enemyMagic ? 0 : hpEhpGain * 0.08;
  const offensiveName = archetype === "APMage" ? "Amplifying Tome" : "Long Sword";
  const offensiveDamageGain = archetype === "APMage" ? apDamageGain : adDamageGain;
  const offensiveEhpGain = 0;
  const defensiveWins = behind || scenarioCode === "COUNTERED_AHEAD";
  const optionA = { name: defensiveName, cost: 500, ehpGainPct: Number(defensiveEhpGain.toFixed(1)), dmgGainPct: Number(defensiveDamageGain.toFixed(1)), verdict: defensiveWins ? "Buy now: crosses the next all-in survival threshold." : "Hold as the defensive pivot if the lane turns." };
  const optionB = { name: offensiveName, cost: 500, ehpGainPct: offensiveEhpGain, dmgGainPct: Number(offensiveDamageGain.toFixed(1)), verdict: defensiveWins ? "Delay: damage does not prevent the next lethal window." : "Buy now: converts the matchup edge into pressure." };
  const firstRecallComparison = { optionA, optionB, winner: defensiveWins ? defensiveName : offensiveName };
  const names = new Map(items.map((item) => [item.id, item.name]));
  const itemName = (id: string) => names.get(id) ?? id.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
  const bootUpgrade = selectLaneBootId(champion, enemyLaner, matchupEdge, liveState, threat);
  const coreIds = Array.from(new Set(build.itemIds)).filter((id) => !["boots", "plated_steelcaps", "mercurys_treads", "armorcrusher_boots", "armored_advance", "chainlaced_crushers", "spellslingers_shoes", "immortal_treads", "gunmetal_greaves"].includes(id));
  const specialCounteredBuild = Boolean(enemyLaner && COUNTERED_MELEE_IDS.has(champion.id.toLowerCase()) && ARMOR_STACKING_JUGGERNAUT_IDS.has(enemyLaner.id.toLowerCase()) && matchupEdge === "Countered");
  const orderedCoreIds = specialCounteredBuild
    ? ["eclipse", ["deaths_dance", "seryldas_grudge"].find((id) => coreIds.includes(id)), "steraks_gage", ...coreIds]
      .filter((id): id is string => Boolean(id))
      .filter((id, index, all) => all.indexOf(id) === index && !(id === "black_cleaver" && all.includes("seryldas_grudge")))
    : coreIds;
  const finalCoreIds = Array.from(new Set(orderedCoreIds));
  const phases: BuildPurchaseStep["phase"][] = ["Starter & First Recall (500g-1000g)", "Component Bridge (1100g-1300g)", "Boot Spike", "Core Item 1", "Core Item 2", "Boot Spike", "Core Item 3", "Situational Slot 4"];
  const componentFor = (id?: string): { id?: string; name: string } => {
    if (!id) return { name: "Save for Core Item 1" };
    const componentMap: Record<string, Array<[string, string]>> = {
      eclipse: [["serrated_dirk", "Serrated Dirk (1,000g)"]], youmuus_ghostblade: [["serrated_dirk", "Serrated Dirk (1,000g)"]],
      trinity_force: [["sheen", "Sheen (900g)"]], dusk_and_dawn: [["sheen", "Sheen (900g)"]], iceborn_gauntlet: [["sheen", "Sheen (900g)"]],
      black_cleaver: [["phage", "Phage (1,100g)"]], riftmaker: [["hextech_alternator", "Hextech Alternator (1,100g)"]], rabadons_deathcap: [["blasting_rod", "Blasting Rod (1,200g)"]],
      void_staff: [["fiendish_codex", "Fiendish Codex (900g)"]], spellslingers_shoes: [["fiendish_codex", "Fiendish Codex (900g)"]],
    };
    const component = componentMap[id]?.[0];
    return component ? { id: component[0], name: component[1] } : { name: `${itemName(id)} components` };
  };
  const bridge = componentFor(finalCoreIds[0]);
  const rawIds = [undefined, bridge.id, "boots", finalCoreIds[0], finalCoreIds[1], bootUpgrade, finalCoreIds[2], finalCoreIds[3]];
  const seenStepIds = new Set<string>();
  const ids = rawIds.map((id) => {
    if (!id || seenStepIds.has(id)) return undefined;
    seenStepIds.add(id);
    return id;
  });
  const costs = [500, 1100, 500, 0, 0, 1000, 0, 0];
  const steps = phases.map((phase, index) => {
    const id = ids[index];
    const name = index === 0 ? firstRecallComparison.winner : index === 1 ? bridge.name : id ? itemName(id) : "Save for next component";
    const ehp = index === 0 && defensiveWins ? defensiveEhpGain : 0;
    const dmg = index === 0 && !defensiveWins ? offensiveDamageGain : 0;
    return { stepNumber: index + 1, phase, itemName: name, itemId: id, goldCost: costs[index], ehpGainPct: Number(ehp.toFixed(1)), damageGainPct: Number(dmg.toFixed(1)), reason: index === 0 ? `Level 4 math: ${name} adds ${ehp.toFixed(1)}% EHP versus ${dmg.toFixed(1)}% rotation damage, so it ${defensiveWins ? "survives the next trade" : "maximizes kill pressure"}.` : index === 2 ? `Boot timing reduces the dominant ${enemyMagic ? "magic" : "physical"} threat before the first completed core.` : `Step ${index + 1} preserves the ${behind ? "stabilization" : "power-curve"} path while spending gold toward ${name}.` };
  });
  const titles: Record<LaneScenarioCode, string> = { ADVANTAGED_AHEAD: "Advantaged Matchup · Playing Ahead", ADVANTAGED_BEHIND: "Advantaged Matchup · Behind Early — Stabilize Mode", COUNTERED_AHEAD: "Countered Matchup · Playing Ahead — Protect the Shutdown", COUNTERED_BEHIND: "Countered Matchup · Playing Behind", EVEN_MATCHUP: "Even Matchup · Build the Reliable Curve" };
  return { scenarioCode, scenarioTitle: titles[scenarioCode], scenarioSummary: `${matchupEdge} theoretical edge combined with ${liveState.toLowerCase()} live gold state. First recall favors ${firstRecallComparison.winner} under the Level 4 EHP/damage model.`, firstRecallComparison, steps };
}

export function inferChampionArchetype(champion: Champion): ChampionArchetype {
  const cid = champion.id.toLowerCase();
  const magicShare = champion.damageProfile?.magic ?? 0;

  if (champion.subclass || champion.championClass) {
    const sub = champion.subclass;
    const cls = champion.championClass;
    if (sub === "Enchanter") return "Enchanter";
    if (sub === "Vanguard" || sub === "Warden" || cls === "Tank") {
      return "VanguardTank";
    }
    if (sub === "Catcher") {
      if (cid === "zyra") return "APMage";
      if (cid === "bard") return "Enchanter";
      return "VanguardTank";
    }
    if (sub === "Marksman" || cls === "Marksman") return "CritMarksman";
    if (sub === "Juggernaut" || sub === "Diver") {
      return magicShare >= 0.6 || AP_BRUISER_IDS.has(cid) ? "APBruiser" : "ADFighter";
    }
    if (sub === "Skirmisher") {
      if (magicShare >= 0.6 || AP_BRUISER_IDS.has(cid)) return "APBruiser";
      if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
      return "ADFighter";
    }
    if (sub === "Assassin") {
      return magicShare >= 0.6 || AP_ASSASSIN_IDS.has(cid) || AP_BRUISER_IDS.has(cid)
        ? "APMage"
        : "ADAssassin";
    }
    if (sub === "Artillery" || sub === "Burst") {
      if (cls === "Fighter") return "ADFighter";
      if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
      return "APMage";
    }
    if (sub === "Battlemage") {
      return AP_BRUISER_IDS.has(cid) ? "APBruiser" : "APMage";
    }
    if (sub === "Specialist") {
      if (champion.archetype === "Tank" || champion.archetype === "VanguardTank" || VANGUARD_TANK_IDS.has(cid)) {
        return "VanguardTank";
      }
      if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
      if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
      if (magicShare >= 0.6) return "APMage";
      return "ADFighter";
    }
  }

  if (champion.archetype) {
    if (champion.archetype === "Tank" || champion.archetype === "VanguardTank") {
      return "VanguardTank";
    }
    if (
      champion.archetype === "Enchanter" ||
      champion.archetype === "ADFighter" ||
      champion.archetype === "APBruiser" ||
      champion.archetype === "ADAssassin" ||
      champion.archetype === "CritMarksman" ||
      champion.archetype === "APMage"
    ) {
      return champion.archetype;
    }
  }
  if (ENCHANTER_IDS.has(cid)) return "Enchanter";
  if (AD_ASSASSIN_IDS.has(cid)) return "ADAssassin";
  if (VANGUARD_TANK_IDS.has(cid)) return "VanguardTank";
  if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
  if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
  if (AP_ASSASSIN_IDS.has(cid)) return "APMage";

  if (champion.abilities.length > 0) {
    if (champion.abilities.some((a) => (a.scaling.bonusAD ?? 0) > 1.3)) {
      return "ADAssassin";
    }
    const hasApScaling = champion.abilities.some((a) => (a.scaling.ap ?? 0) >= 0.5);
    const hasAdScaling = champion.abilities.some(
      (a) => (a.scaling.totalAD ?? 0) + (a.scaling.bonusAD ?? 0) >= 0.8
    );
    if (hasApScaling && !hasAdScaling) return "APMage";
    if (hasAdScaling && !champion.isRanged) return "ADFighter";
  }

  const roles = (champion.roles ?? []).map((r) => r.toLowerCase());
  const hasRole = (...tokens: string[]) =>
    roles.some((r) => tokens.some((t) => r.includes(t)));

  if (hasRole("辅助", "support") && hasRole("坦克", "tank")) return "VanguardTank";
  if (hasRole("射手", "marksman")) return "CritMarksman";
  if (hasRole("法师", "mage")) return "APMage";
  if (hasRole("刺客", "assassin")) return "ADAssassin";
  if (hasRole("战士", "fighter")) return "ADFighter";
  if (hasRole("坦克", "tank")) return "VanguardTank";
  if (hasRole("辅助", "support")) return "Enchanter";

  return champion.isRanged ? "CritMarksman" : "ADFighter";
}

const SPELL_WEAVING_CRIT_CASTER_IDS = new Set([
  "smolder",
  "ezreal",
  "jhin",
  "lucian",
  "corki",
]);

const RESIST_WARDEN_IDS = new Set([
  "ksante",
  "k_sante",
  "ornn",
  "rammus",
  "malphite",
]);

const AD_COMBO_CASTER_DIVER_IDS = new Set([
  "renekton",
  "aatrox",
  "riven",
  "pantheon",
  "kayn_rhaast",
  "ambessa",
]);

const CRIT_SKIRMISHER_CALC_IDS = new Set([
  "yasuo",
  "yone",
  "tryndamere",
  "nilah",
]);

const ON_HIT_MARKSMAN_IDS = new Set([
  "vayne",
  "kogmaw",
  "kog_maw",
  "kaisa",
  "kai_sa",
  "varus",
  "kalista",
]);

const HP_SCALING_BRUISER_TANK_IDS = new Set([
  "drmundo",
  "dr_mundo",
  "sett",
  "sion",
  "chogath",
  "cho_gath",
  "volibear",
  "zac",
  "tahm_kench",
]);

const BURN_DOT_SPECIALIST_IDS = new Set([
  "mordekaiser",
  "brand",
  "amumu",
  "rumble",
  "lillia",
  "singed",
  "swain",
  "teemo",
  "zyra",
  "morgana",
  "aurelion_sol",
  "aurelionsol",
  "malzahar",
  "fiddlesticks",
]);

const MELEE_AURA_TANK_IDS = new Set([
  "ornn",
  "shen",
  "sion",
  "dr_mundo",
  "drmundo",
  "malphite",
  "volibear",
  "nautilus",
  "alistar",
  "leona",
]);

export function computeBurnAffinity(
  champion: Champion,
  resolvedArchetype?: ChampionArchetype
): number {
  const cid = champion.id.toLowerCase();
  if (BURN_DOT_SPECIALIST_IDS.has(cid)) return 0.9;
  if (MELEE_AURA_TANK_IDS.has(cid)) return 0.62;
  const archetype = resolvedArchetype ?? inferChampionArchetype(champion);
  const sub = champion.subclass;
  if (
    archetype === "ADAssassin" ||
    archetype === "CritMarksman" ||
    sub === "Assassin" ||
    sub === "Marksman"
  ) {
    return 0.15;
  }
  if (archetype === "VanguardTank" && !champion.isRanged) {
    return 0.58;
  }
  if (sub === "Battlemage" || archetype === "APBruiser") {
    return 0.5;
  }
  if (archetype === "APMage") {
    return 0.35;
  }
  return 0.25;
}

function appendBurnSynergyTag(tags: string[], burnAffinity: number): string[] {
  if (burnAffinity >= 0.75 && !tags.includes("Burn / DoT Specialist")) {
    return [...tags, "Burn / DoT Specialist"];
  }
  return tags;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

export function analyzeChampionKit(champion: Champion): ChampionKitAnalysis {
  const cid = champion.id.toLowerCase();
  const mech = champion.passive?.mechanics;
  const sub = champion.subclass;
  const archetype = inferChampionArchetype(champion);
  const burnAffinity = computeBurnAffinity(champion, archetype);
  const hasCalibrated = champion.abilities.length > 0;
  const abilities = hasCalibrated
    ? champion.abilities
    : synthesizeArchetypeAbilities(champion);

  let totalBonusAdRatio = 0;
  let totalAdRatio = 0;
  let totalApRatio = 0;
  let totalBonusHpRatio = 0;
  let totalMaxHpRatio = 0;
  let totalBonusArmorRatio = 0;
  let totalBonusMrRatio = 0;
  let minBasicCd = 12;

  for (const ab of abilities) {
    totalBonusAdRatio += ab.scaling.bonusAD ?? 0;
    totalAdRatio += ab.scaling.totalAD ?? 0;
    totalApRatio += ab.scaling.ap ?? 0;
    totalBonusHpRatio += ab.scaling.bonusHP ?? 0;
    totalMaxHpRatio += ab.scaling.maxHP ?? 0;
    totalBonusArmorRatio += ab.scaling.bonusArmor ?? 0;
    totalBonusMrRatio += ab.scaling.bonusMR ?? 0;
    if (!ab.id.includes("_r") && !ab.id.includes("ult") && ab.cooldown.length > 0) {
      const rank4Cd = ab.cooldown[ab.cooldown.length - 1] ?? 8;
      if (rank4Cd > 0) {
        minBasicCd = Math.min(minBasicCd, rank4Cd);
      }
    }
  }

  const hasCritAbility = abilities.some((a) => a.canCrit);
  const hasOnHitAbility = abilities.some((a) => a.triggersOnHit);
  const hasCritToAbility = (mech?.critToAbilityDamageRatio ?? 0) > 0;
  const hasDoubleCrit =
    Boolean(mech?.doubleCritChance) || CRIT_SKIRMISHER_CALC_IDS.has(cid);
  const hasResistPassive = (mech?.allOutBonusResistMaxHpRatio ?? 0) > 0;
  const hasApToAs = Boolean(
    champion.kitPassive?.apToAttackSpeedPer100AP ||
      champion.passive?.attackSpeedPerAp
  );
  const hasPassiveAs = Boolean(
    champion.kitPassive?.baseStackedAttackSpeedPct ||
      champion.passive?.bonusAttackSpeed
  );
  const hasPassiveOnHit = Boolean(
    champion.kitPassive?.onHitMagic ||
      champion.passive?.onHitMagicApRatio ||
      champion.passive?.onHitMagicBase ||
      mech?.targetMaxHpProcPct
  );

  // 1. Spell-Weaving Crit Casters (Smolder, Ezreal, Jhin, Lucian, Corki)
  if (hasCritToAbility || SPELL_WEAVING_CRIT_CASTER_IDS.has(cid)) {
    const isSmolder = cid === "smolder" || hasCritToAbility;
    if (isSmolder) {
      return {
        playstyleTag: "Spell-Weaving Crit Caster",
        summary:
          "Dragon Practice scales Q (Super Scorcher Breath) by +7.5% damage per 10% Crit Rate (up to +75%) and triggers Spellblade/on-hit. Prioritize Crit, Ability Haste, AD, and Sheen over Attack Speed or BORK/Black Cleaver.",
        abilityCasterWeight: 0.92,
        autoAttackWeight: 0.35,
        sheenAffinity: 0.85,
        critAffinity: 0.95,
        onHitAffinity: 0.15,
        resistScalingWeight: 0,
        hpScalingWeight: 0,
        burnAffinity,
        needsAttackSpeed: false,
        synergyTags: appendBurnSynergyTag(
          [
            "Crit-Scaling Q (Dragon Practice)",
            "Spellblade Weaving (Trinity / ER)",
            "Ability Haste & AD Caster",
          ],
          burnAffinity
        ),
        trapTags: [
          "Avoid Blade of the Ruined King (AS / On-Hit Trap)",
          "Avoid Black Cleaver (use Mortal Reminder / LDR)",
        ],
      };
    }
    return {
      playstyleTag: "Spell-Weaving Crit Caster",
      summary: `${champion.name} deals primary damage through low-cooldown AD/Crit spell rotations and Spellblade weaving rather than stationary Attack Speed DPS.`,
      abilityCasterWeight: 0.85,
      autoAttackWeight: cid === "lucian" || cid === "jhin" ? 0.55 : 0.4,
      sheenAffinity: cid === "jhin" ? 0.35 : 0.85,
      critAffinity: cid === "ezreal" ? 0.75 : 0.9,
      onHitAffinity: cid === "ezreal" ? 0.3 : 0.15,
      resistScalingWeight: 0,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "Spellblade Weaving",
          "Crit / AD Ability Scaling",
          "Ability Haste Burst",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Pure Attack Speed Zeal Stacking",
        "Avoid Non-Crit On-Hit Traps",
      ],
    };
  }

  // 2. Resist-Scaling Wardens & Vanguards (K'Sante, Ornn, Rammus, Malphite)
  const hasStrongResistScaling =
    hasResistPassive ||
    RESIST_WARDEN_IDS.has(cid) ||
    totalBonusArmorRatio + totalBonusMrRatio >= 0.35;
  if (hasStrongResistScaling && !HP_SCALING_BRUISER_TANK_IDS.has(cid)) {
    const isWarden = sub === "Warden" || cid === "ksante" || cid === "k_sante";
    return {
      playstyleTag: isWarden
        ? "Resist-Scaling Warden"
        : "Resist-Scaling Vanguard",
      summary: `${champion.name}'s Passive and abilities convert Bonus Armor & Magic Resist directly into damage and frontline mitigation. Prioritize Iceborn Gauntlet, Amaranth's Twinguard, and resist tank cores while avoiding zero-resist pure HP items.`,
      abilityCasterWeight: 0.7,
      autoAttackWeight: cid === "ksante" || cid === "k_sante" ? 0.45 : 0.25,
      sheenAffinity: cid === "ksante" || cid === "k_sante" ? 0.8 : 0.55,
      critAffinity: 0,
      onHitAffinity: cid === "ksante" || cid === "k_sante" ? 0.25 : 0.1,
      resistScalingWeight: 0.95,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "Bonus Armor & MR Ratios",
          "Iceborn Gauntlet + Twinguard Synergy",
          "Resist-Weighted EHP & Peel",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Warmog's Armor & Heartsteel (Pure HP without Resists)",
        "Avoid Raw AD / Crit Carry Items",
      ],
    };
  }

  // 3. AP/On-Hit Juggernauts & Hybrid Skirmishers (Volibear, Jax, etc.)
  if (
    cid === "volibear" ||
    hasApToAs ||
    (hasPassiveOnHit && hasPassiveAs) ||
    cid === "jax"
  ) {
    const isVoli = cid === "volibear" || sub === "Juggernaut";
    if (isVoli) {
      return {
        playstyleTag: "AP/On-Hit Juggernaut",
        summary:
          "The Relentless Storm converts AP into Attack Speed (+20% AS per 100 AP) and chain-lightning magic on-hit damage, while W/E scale with Bonus HP, Total AD, and AP.",
        abilityCasterWeight: 0.65,
        autoAttackWeight: 0.85,
        sheenAffinity: 0.85,
        critAffinity: 0,
        onHitAffinity: 0.88,
        resistScalingWeight: 0.2,
        hpScalingWeight: 0.72,
        burnAffinity,
        needsAttackSpeed: true,
        synergyTags: appendBurnSynergyTag(
          [
            "AP -> Attack Speed & On-Hit Lightning",
            "Spellblade (Dusk & Dawn / Trinity)",
            "Bonus HP & Max-HP Shield Scaling",
          ],
          burnAffinity
        ),
        trapTags: [
          "Avoid Crit / Marksman Items",
          "Avoid Pure Lethality",
        ],
      };
    }
    return {
      playstyleTag: "AP/On-Hit Skirmisher",
      summary: `${champion.name} stacks Attack Speed and magic on-hit procs from passive/R alongside low-CD Spellblade weaving for extended dueling DPS.`,
      abilityCasterWeight: 0.6,
      autoAttackWeight: 0.9,
      sheenAffinity: 0.85,
      critAffinity: 0,
      onHitAffinity: 0.9,
      resistScalingWeight: cid === "jax" ? 0.25 : 0.1,
      hpScalingWeight: 0.35,
      burnAffinity,
      needsAttackSpeed: true,
      synergyTags: appendBurnSynergyTag(
        [
          "Stacked AS & Magic On-Hit",
          "Spellblade Weaving (Trinity / Dusk & Dawn)",
          "Hybrid AD/AP Skirmish Scaling",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Pure Crit Marksman Items",
        "Avoid Pure Lethality",
      ],
    };
  }

  // 4. AD-Combo Caster Divers (Renekton, Aatrox, Riven, Pantheon, Rhaast, Ambessa)
  const isPureAdDiver =
    AD_COMBO_CASTER_DIVER_IDS.has(cid) ||
    (sub === "Diver" &&
      !champion.isRanged &&
      totalBonusAdRatio + totalAdRatio >= 2.2 &&
      totalApRatio <= 0.35 &&
      !hasPassiveAs &&
      !hasPassiveOnHit &&
      minBasicCd >= 6);
  if (isPureAdDiver) {
    return {
      playstyleTag:
        sub === "Skirmisher"
          ? "AD-Combo Caster Skirmisher"
          : "AD-Combo Caster Diver",
      summary: `${champion.name} relies on high Bonus-AD ability combos rather than prolonged auto-attacks or low-CD Sheen spam. Prioritize Eclipse, Black Cleaver, Spear of Shojin, and Sundered Sky.`,
      abilityCasterWeight: 0.92,
      autoAttackWeight: 0.25,
      sheenAffinity: 0.1,
      critAffinity: 0,
      onHitAffinity: 0.1,
      resistScalingWeight: 0,
      hpScalingWeight: totalBonusHpRatio + totalMaxHpRatio > 0 ? 0.35 : 0.2,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "High Bonus-AD Ability Ratios",
          "Eclipse / Black Cleaver / Shojin Spike",
          "Bruiser Anti-Burst (Sterak's / Death's Dance)",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Trinity Force (Long Cooldowns / Low Sheen Uptime)",
        "Avoid Attack Speed & On-Hit Items",
      ],
    };
  }

  // 5. AD Artillery Casters (Jayce)
  const physShare = champion.damageProfile?.physical ?? 0;
  const totalAdAbility = totalBonusAdRatio + totalAdRatio;
  const adRatioShare =
    totalAdAbility + totalApRatio > 0
      ? totalAdAbility / (totalAdAbility + totalApRatio)
      : archetype === "ADFighter" ||
        archetype === "ADAssassin" ||
        archetype === "CritMarksman"
      ? 1
      : 0;
  const adAffinity = Math.max(physShare, adRatioShare);
  if (cid === "jayce" || (sub === "Artillery" && adAffinity >= 0.6)) {
    return {
      playstyleTag: "Artillery AD Caster / Lethality-Crit",
      summary: `${champion.name} deals primary burst through high bonus-AD ability poke and stance-swap combos, amplified by Hyper Charge 3-auto crit burst. Prioritize Lethality, Armor Penetration, Ability Haste, and AD-Crit burst while avoiding tank-wall HP items and attack-speed on-hit traps.`,
      abilityCasterWeight: 0.95,
      autoAttackWeight: 0.45,
      sheenAffinity: 0.25,
      critAffinity: 0.55,
      onHitAffinity: 0.1,
      resistScalingWeight: 0,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "High Bonus AD Ratios",
          "Lethality & Armor Pen",
          "First Strike / Eclipse Poke",
          "Hyper Charge Crit Burst",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Tank-Wall / Warmog's Items",
        "Avoid Attack Speed / On-Hit (BORK)",
      ],
    };
  }

  // 6. Crit Melee Skirmishers (Yasuo, Yone, Tryndamere, Nilah)
  if (hasDoubleCrit) {
    return {
      playstyleTag: "Crit Melee Skirmisher",
      summary: `${champion.name}'s kit multiplies or scales directly with Critical Strike Chance and melee sustained DPS.`,
      abilityCasterWeight: 0.45,
      autoAttackWeight: 0.9,
      sheenAffinity: 0.25,
      critAffinity: 0.95,
      onHitAffinity: 0.3,
      resistScalingWeight: 0,
      hpScalingWeight: 0.1,
      burnAffinity,
      needsAttackSpeed: cid !== "nilah",
      synergyTags: appendBurnSynergyTag(
        [
          hasDoubleCrit ? "2x Crit Chance / Crit Amplification" : "Crit Duelist",
          "Melee Sustained DPS & Lifesteal",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Overcapping Crit Beyond 100%",
        "Avoid Pure AP / Enchanter Items",
      ],
    };
  }

  // 6. General Roster Formula
  const isOnHitAdc = ON_HIT_MARKSMAN_IDS.has(cid);
  const rawCaster =
    archetype === "APMage" ||
    archetype === "ADAssassin" ||
    archetype === "Enchanter"
      ? 0.9
      : archetype === "CritMarksman"
      ? isOnHitAdc
        ? 0.25
        : 0.4
      : clamp01((totalBonusAdRatio + totalApRatio) / 3.5);
  const rawAuto =
    archetype === "CritMarksman"
      ? 0.92
      : sub === "Skirmisher"
      ? 0.82
      : sub === "Juggernaut" || sub === "Diver"
      ? 0.58
      : 0.2;
  const sheenAffinity =
    archetype === "Enchanter" || archetype === "APMage"
      ? cid === "lich_bane" ||
        cid === "ekko" ||
        cid === "fizz" ||
        cid === "evelynn" ||
        cid === "akali" ||
        cid === "twisted_fate" ||
        cid === "twistedfate"
        ? 0.75
        : 0.25
      : minBasicCd <= 5.5 || hasOnHitAbility
      ? 0.75
      : sub === "Juggernaut" || sub === "Skirmisher" || sub === "Warden"
      ? 0.65
      : 0.35;
  const critAffinity =
    archetype === "CritMarksman"
      ? isOnHitAdc
        ? 0.55
        : 0.9
      : hasCritAbility
      ? 0.75
      : 0;
  const onHitAffinity = isOnHitAdc
    ? 0.9
    : hasPassiveOnHit || hasOnHitAbility
    ? 0.75
    : sub === "Skirmisher"
    ? 0.6
    : 0.15;
  const resistScalingWeight = clamp01(
    (totalBonusArmorRatio + totalBonusMrRatio) / 0.8 +
      (sub === "Vanguard" || sub === "Warden" ? 0.55 : 0)
  );
  const hpScalingWeight = clamp01(
    (totalBonusHpRatio + totalMaxHpRatio) / 0.2 +
      (champion.kitPassive?.selfShield?.maxHpRatio ? 0.35 : 0) +
      (HP_SCALING_BRUISER_TANK_IDS.has(cid) ? 0.55 : 0)
  );
  const needsAttackSpeed =
    rawAuto >= 0.75 || onHitAffinity >= 0.65 || hasPassiveAs;

  const magicShare = champion.damageProfile?.magic ?? 0;
  const apRatioShare =
    totalAdAbility + totalApRatio > 0
      ? totalApRatio / (totalAdAbility + totalApRatio)
      : archetype === "APMage" || archetype === "APBruiser"
      ? 1
      : 0;
  const apAffinity = Math.max(magicShare, apRatioShare);
  const isApBurstAssassin =
    AP_BURST_ASSASSIN_IDS.has(cid) ||
    (sub === "Assassin" && apAffinity >= 0.55);

  let playstyleTag = "Balanced Fighter";
  if (isApBurstAssassin) playstyleTag = "AP Burst Assassin";
  else if (archetype === "Enchanter") playstyleTag = "Utility Enchanter";
  else if (archetype === "VanguardTank") playstyleTag = "Frontline CC Vanguard";
  else if (archetype === "APBruiser") playstyleTag = "AP Drain / Skirmish Bruiser";
  else if (archetype === "APMage")
    playstyleTag = sub === "Battlemage" ? "Zone Battlemage" : sub === "Artillery" ? "Long-Range Artillery Mage" : "AP Burst Mage";
  else if (archetype === "ADAssassin") playstyleTag = "AD Lethality Assassin";
  else if (archetype === "CritMarksman")
    playstyleTag = isOnHitAdc ? "On-Hit Hypercarry Marksman" : "Crit Hypercarry Marksman";
  else if (sub === "Juggernaut") playstyleTag = "Frontline Brawl Juggernaut";
  else if (sub === "Diver") playstyleTag = "Backline Dive Fighter";
  else if (sub === "Skirmisher") playstyleTag = "Sustained Melee Skirmisher";

  const synergyTags: string[] = isApBurstAssassin
    ? [
        "High AP Burst Ratios",
        "Flat Magic Pen & Execute",
        "Electrocute / First Strike",
      ]
    : [];
  if (!isApBurstAssassin) {
    if (rawCaster >= 0.75) synergyTags.push("Ability Rotation & Haste");
    if (sheenAffinity >= 0.65) synergyTags.push("Spellblade Weaving");
    if (critAffinity >= 0.7) synergyTags.push("Critical Strike Scaling");
    if (onHitAffinity >= 0.65) synergyTags.push("On-Hit & Attack Speed");
    if (resistScalingWeight >= 0.5) synergyTags.push("Armor / MR Frontline EHP");
    if (hpScalingWeight >= 0.45) synergyTags.push("Bonus HP & Shield Ratios");
    if (burnAffinity >= 0.75) synergyTags.push("Burn / DoT Specialist");
    if (synergyTags.length === 0) synergyTags.push(`${archetype} Core Stats`);
  }

  const trapTags: string[] = isApBurstAssassin
    ? [
        "Avoid Long-Range Poke Items (Horizon Focus)",
        "Avoid Mana Items on Manaless Kits",
      ]
    : [];
  if (!isApBurstAssassin) {
    if (archetype === "APMage" || archetype === "APBruiser") {
      trapTags.push("Avoid Physical Armor Pen (Black Cleaver / Serylda's)");
    } else if (archetype === "ADFighter" && !isHybridChampion(champion)) {
      trapTags.push("Avoid Pure Crit / Lethality Glass-Cannon Traps");
    } else if (archetype === "VanguardTank") {
      trapTags.push("Avoid Zero-EHP Glass-Cannon Carry Items");
    } else if (archetype === "Enchanter") {
      trapTags.push("Avoid Selfish Solo-Carry Pen Items (Void Staff)");
    } else if (!needsAttackSpeed) {
      trapTags.push("Avoid Low-Synergy Attack Speed Items");
    }
  }

  return {
    playstyleTag,
    summary: `${champion.name} plays as a ${playstyleTag} (${champion.championClass ?? archetype}${sub ? ` · ${sub}` : ""}), scaling best with ${synergyTags.slice(0, 2).join(" and ").toLowerCase()}.`,
    abilityCasterWeight: isApBurstAssassin ? Math.max(0.9, rawCaster) : rawCaster,
    autoAttackWeight: rawAuto,
    sheenAffinity,
    critAffinity,
    onHitAffinity,
    resistScalingWeight,
    hpScalingWeight,
    burnAffinity,
    needsAttackSpeed,
    synergyTags,
    trapTags,
  };
}

export function synthesizeArchetypeAbilities(champion: Champion): Ability[] {
  if (isHybridChampion(champion)) {
    return [
      {
        id: "syn_hybrid_primary",
        name: "Hybrid Primary Strike (Archetype)",
        damageType: "physical",
        base: [55, 100, 145, 190],
        scaling: { totalAD: 0.9, ap: 0.55 },
        cooldown: [7, 6, 5, 4],
        hits: 1,
        canCrit: false,
      },
      {
        id: "syn_hybrid_magic",
        name: "Hybrid Elemental Burst (Archetype)",
        damageType: "magic",
        base: [75, 125, 175, 225],
        scaling: { bonusAD: 0.65, ap: 0.75, bonusHP: 0.05 },
        cooldown: [10, 9, 8, 7],
        hits: 1,
        canCrit: false,
      },
      {
        id: "syn_hybrid_ult",
        name: "Hybrid Ultimate (Archetype)",
        damageType: "magic",
        base: [160, 275, 390, 390],
        scaling: { bonusAD: 1.0, ap: 0.9, targetMaxHP: 0.08 },
        cooldown: [75, 65, 55, 55],
        hits: 1,
        canCrit: false,
      },
    ];
  }

  const archetype = inferChampionArchetype(champion);
  switch (archetype) {
    case "APMage":
      return [
        {
          id: "syn_poke",
          name: "Primary Spell (Archetype)",
          damageType: "magic",
          base: [80, 140, 200, 260],
          scaling: { ap: 0.75 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_burst",
          name: "Secondary Burst (Archetype)",
          damageType: "magic",
          base: [70, 120, 170, 220],
          scaling: { ap: 0.65 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_ult",
          name: "Ultimate Combo (Archetype)",
          damageType: "magic",
          base: [160, 280, 400, 400],
          scaling: { ap: 0.9 },
          cooldown: [70, 60, 50, 50],
          hits: 1,
          canCrit: false,
        },
      ];
    case "APBruiser":
      return [
        {
          id: "syn_apb_q",
          name: "Skirmish Spell (Archetype)",
          damageType: "magic",
          base: [70, 125, 180, 235],
          scaling: { ap: 0.7, bonusHP: 0.03 },
          cooldown: [6.5, 5.5, 4.5, 3.5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_apb_e",
          name: "Sustained Zone (Archetype)",
          damageType: "magic",
          base: [85, 140, 195, 250],
          scaling: { ap: 0.65 },
          cooldown: [11, 10, 9, 8],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_apb_autos",
          name: "2-Auto Weave (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 2,
          canCrit: false,
        },
      ];
    case "CritMarksman":
      return [
        {
          id: "syn_spell",
          name: "AD Skillshot (Archetype)",
          damageType: "physical",
          base: [50, 95, 140, 185],
          scaling: { bonusAD: 1.1 },
          cooldown: [8, 7, 6, 5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_autos",
          name: "3-Auto Skirmish (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 3,
          canCrit: true,
        },
      ];
    case "ADAssassin":
      return [
        {
          id: "syn_q",
          name: "Primary AD Burst (Archetype)",
          damageType: "physical",
          base: [75, 135, 195, 255],
          scaling: { bonusAD: 1.35 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_w",
          name: "Secondary AD Strike (Archetype)",
          damageType: "physical",
          base: [60, 105, 150, 195],
          scaling: { bonusAD: 1.1 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_r",
          name: "Finisher Combo (Archetype)",
          damageType: "physical",
          base: [150, 250, 350, 350],
          scaling: { bonusAD: 1.5 },
          cooldown: [65, 55, 45, 45],
          hits: 1,
          canCrit: false,
        },
      ];
    case "VanguardTank":
      return [
        {
          id: "syn_tank_magic",
          name: "Engage / AOE Impact (Archetype)",
          damageType: "magic",
          base: [80, 130, 180, 230],
          scaling: { bonusHP: 0.08, ap: 0.4 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_tank_phys",
          name: "Follow-up Strike (Archetype)",
          damageType: "physical",
          base: [70, 115, 160, 205],
          scaling: { totalAD: 0.8, bonusHP: 0.06 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
      ];
    case "Enchanter":
      return [
        {
          id: "syn_sup_q",
          name: "Utility Poke (Archetype)",
          damageType: "magic",
          base: [75, 120, 165, 210],
          scaling: { ap: 0.65 },
          cooldown: [8, 7, 6, 5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_sup_r",
          name: "Teamfight Ultimate (Archetype)",
          damageType: "magic",
          base: [130, 210, 290, 290],
          scaling: { ap: 0.75 },
          cooldown: [75, 65, 55, 55],
          hits: 1,
          canCrit: false,
        },
      ];
    case "ADFighter":
    default:
      return [
        {
          id: "syn_fighter_q",
          name: "Main Fighter Strike (Archetype)",
          damageType: "physical",
          base: [55, 95, 135, 175],
          scaling: { totalAD: 1.05 },
          cooldown: [6, 5.5, 5, 4.5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_fighter_e",
          name: "Gap-Closer Hit (Archetype)",
          damageType: "physical",
          base: [45, 85, 125, 165],
          scaling: { bonusAD: 0.9 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_fighter_autos",
          name: "2-Auto Reset (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 2,
          canCrit: true,
        },
      ];
  }
}

export function getActiveMinorRuneIds(build: BuildConfig): string[] {
  if (build.runePage) {
    return [
      build.runePage.primaryRow1,
      build.runePage.primaryRow2,
      build.runePage.primaryRow3,
      build.runePage.secondaryRune,
    ].filter(Boolean);
  }
  return build.minorRuneIds ?? [];
}

/**
 * Wild Rift non-linear level growth using Tencent's growthfix1..15 table
 * (0.74x at Lv2 up to 1.26x at Lv15, summing to 14.0x at Lv15).
 * Falls back to linear (level - 1) if growthCurve is omitted.
 */
export function cumulativeGrowthMultiplier(
  level: number,
  growthCurve?: number[]
): number {
  const clamped = Math.max(1, Math.min(15, Math.floor(level)));
  if (!growthCurve || growthCurve.length < clamped) {
    return clamped - 1;
  }
  let sum = 0;
  for (let i = 1; i < clamped; i++) {
    const step = growthCurve[i];
    sum += step > 10 ? step / 10000 : step;
  }
  return sum;
}

function scaleAtLevel(
  base: number,
  perLevel: number,
  level: number,
  growthCurve?: number[]
): number {
  return base + perLevel * cumulativeGrowthMultiplier(level, growthCurve);
}

/**
 * Applies resistance mitigation strictly in League / Wild Rift order:
 * 1. Flat Reduction -> 2. % Reduction -> 3. % Penetration -> 4. Flat Penetration
 */
export function computeEffectiveResist(
  resist: number,
  flatReduction: number,
  percentReduction: number,
  percentPen: number,
  flatPen: number
): number {
  let eff = resist - flatReduction;
  if (eff > 0) {
    eff *= 1 - percentReduction;
  }
  if (eff > 0) {
    eff *= 1 - percentPen;
    eff = Math.max(0, eff - flatPen);
  }
  return eff;
}

export function postMitigationMultiplier(effectiveResist: number): number {
  if (effectiveResist >= 0) {
    return 100 / (100 + effectiveResist);
  }
  return 2 - 100 / (100 - effectiveResist);
}

const UNIQUE_GROUP_LABELS: Record<string, string> = {
  last_whisper: "% Armor Pen / Shred (1 max: Cleaver, LDR, Mortal, Serylda's, Terminus)",
  void_pen: "% Magic Pen (Void / Blight)",
  boots: "Boots",
  spellblade: "Spellblade",
  tear: "Tear of the Goddess",
  lifeline: "Lifeline",
  crit_amp: "Crit Modifier",
  cleaver: "Armor Shred (Black Cleaver / Terminus)",
  deathcap: "Deathcap",
  immolate: "Immolate Aura (1 max: Sunfire Aegis or Hollow Radiance)",
  support_quest: "Support Quest (1 max)",
};

export function getItemRestrictionReason(
  candidate: Item,
  champion: Champion,
  otherEquippedItems: Item[]
): string | null {
  if (candidate.rangedOnly && !champion.isRanged) {
    return "Ranged champions only";
  }
  if (candidate.meleeOnly && champion.isRanged) {
    return "Melee champions only";
  }
  for (const equipped of otherEquippedItems) {
    if (equipped.id === candidate.id) {
      return `Already equipped`;
    }
    for (const group of candidate.uniqueGroups) {
      if (equipped.uniqueGroups.includes(group)) {
        const label = UNIQUE_GROUP_LABELS[group] ?? group;
        return `Conflicts with ${equipped.name} (${label})`;
      }
    }
  }
  return null;
}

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
      runeStacks > 0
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
    if (champion.passive.physicalAbilityVamp) {
      vamp += champion.passive.physicalAbilityVamp;
    }
  }

  if (passiveMech?.doubleCritChance) {
    critChance *= 2;
  }
  if (passiveMech?.innateArmorPenPct) {
    armPenRemain *= 1 - passiveMech.innateArmorPenPct;
  }
  const innateMagicPen =
    passiveMech?.innateMagicPenPct ?? champion.passive?.bonusPctMagicPen;
  if (innateMagicPen) {
    mrPenRemain *= 1 - innateMagicPen;
  }

  const clampedCrit = Math.min(1, critChance);
  const attackSpeed = Math.min(
    2.5,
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
    percentArmorPen: 1 - armPenRemain,
    percentArmorReduction: 1 - armRedRemain,
    flatMagicPen,
    percentMagicPen: 1 - mrPenRemain,
    percentMagicReduction: 1 - mrRedRemain,
    flatMagicReduction,
    tenacity: 1 - tenacityRemain,
    vamp,
    healShieldPower,
    utilityTags: Array.from(utilitySet).sort(),
    warnings,
  };
}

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
      } else if (passive.type === "targetMaxHpPhysicalProc") {
        bonusPhysicalProcRaw += target.maxHP * passive.pct;
      } else if (passive.type === "spellbladeMaxHp") {
        const pct = champion.isRanged ? passive.rangedPct : passive.meleePct;
        bonusPhysicalProcRaw += target.maxHP * pct;
      } else if (passive.type === "spellbladeAp") {
        const raw = stats.baseAD * passive.baseAdMult + stats.ap * passive.apRatio;
        bonusMagicProcRaw += raw;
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
    const perHitRaw =
      (p.onHitMagicBase ?? 0) +
      (p.onHitMagicPerLevel ?? 0) * (level - 1) +
      (p.onHitMagicApRatio ?? 0) * stats.ap;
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

  const rankIdx = Math.min(3, Math.max(0, Math.floor((level - 1) / 3)));
  const bonusArmor = stats.bonusArmor ?? 0;
  const bonusMR = stats.bonusMR ?? 0;
  const abilityBreakdown = activeAbilities.map((ab) => {
    const base = ab.base[Math.min(rankIdx, ab.base.length - 1)] ?? 0;
    const rawPerHit =
      base +
      (ab.scaling.totalAD ?? 0) * stats.totalAD +
      (ab.scaling.bonusAD ?? 0) * stats.bonusAD +
      (ab.scaling.ap ?? 0) * stats.ap +
      (ab.scaling.bonusHP ?? 0) * stats.bonusHP +
      (ab.scaling.maxHP ?? 0) * stats.maxHP +
      (ab.scaling.bonusArmor ?? 0) * bonusArmor +
      (ab.scaling.bonusMR ?? 0) * bonusMR +
      (ab.scaling.targetMaxHP ?? 0) * target.maxHP +
      (ab.scaling.targetBonusHP ?? 0) * target.bonusHP +
      (ab.scaling.targetMissingHP ?? 0) * (target.maxHP * 0.5);

    const hitMultiplier = ab.canCrit ? critFactor : 1;
    const resistMult =
      ab.damageType === "physical"
        ? physMult
        : ab.damageType === "magic"
        ? magicMult
        : 1;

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
      battleZealMult *
      firstStrikeMult;

    comboBurst += totalDamage;

    const baseCd = ab.cooldown[Math.min(rankIdx, ab.cooldown.length - 1)] ?? 1;
    const effectiveCd = baseCd / (1 + stats.abilityHaste / 100);

    return {
      name: ab.name,
      damage: totalDamage,
      cooldown: effectiveCd,
    };
  });

  const onHitComboEligible =
    archetype === "ADFighter" ||
    archetype === "APBruiser" ||
    archetype === "CritMarksman" ||
    isHybridChampion(champion);
  if (onHitComboEligible && onHitPerAuto > 0) {
    comboBurst += onHitPerAuto * 2;
  }
  if (hasSpellbladeDoubleOnHit && onHitPerAuto > 0) {
    comboBurst += onHitPerAuto;
  }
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
  };

  return {
    ...partialResult,
    calibrationApplied: calibrationRow ? { bucket: calibrationBucket, multiplier: calibrationRow.damageMultiplier, sampleSize: calibrationRow.sampleSize } : undefined,
    wpa: computeSimulatedWPA(champion, level, partialResult, threat),
  };
}

const SLOT_STAGE_SPECS: ReadonlyArray<{
  level: number;
  stageLabel: string;
  hp: number;
  bonusHp: number;
  armor: number;
  mr: number;
  burst: number;
}> = [
  { level: 7, stageLabel: "Slot 1 (Lv 7)", hp: 0.52, bonusHp: 0.2, armor: 0.5, mr: 0.65, burst: 0.55 },
  { level: 9, stageLabel: "Slot 2 (Lv 10)", hp: 0.75, bonusHp: 0.5, armor: 0.72, mr: 0.8, burst: 0.72 },
  { level: 11, stageLabel: "Slot 3 (Lv 12)", hp: 0.86, bonusHp: 0.7, armor: 0.84, mr: 0.9, burst: 0.84 },
  { level: 13, stageLabel: "Slot 4 (Lv 15)", hp: 1, bonusHp: 1, armor: 1, mr: 1, burst: 1 },
  { level: 14, stageLabel: "Slot 5 (Lv 15)", hp: 1, bonusHp: 1, armor: 1, mr: 1, burst: 1 },
  { level: 15, stageLabel: "Slot 6 (Lv 15)", hp: 1.0, bonusHp: 1.0, armor: 1.0, mr: 1.0, burst: 1.0 },
];

function isBootSlotItem(item: Item): boolean {
  if (item.tier === "enchant") return false;
  return item.uniqueGroups.includes("boots") || item.category === "Boots";
}

function normalizeSlotWinProbabilities(rawScores: number[]): number[] {
  const n = rawScores.length;
  if (n === 0) return [];
  if (n === 1) return [100];

  const temperature = 2.0;
  const maxScore = Math.max(...rawScores);
  const weights = rawScores.map((s) => Math.exp((s - maxScore) / temperature));
  const weightSum = weights.reduce((sum, w) => sum + w, 0) || 1;

  // Largest-remainder rounding in tenths of a percent so probabilities sum strictly to 100.0%
  const exactTenths = weights.map((w) => (w / weightSum) * 1000);
  const floors = exactTenths.map((v) => Math.floor(v));
  const remainder = 1000 - floors.reduce((sum, v) => sum + v, 0);
  const order = exactTenths
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < remainder; i++) {
    floors[order[i % n].idx] += 1;
  }
  return floors.map((v) => v / 10);
}

function evaluateCandidateAtSlot(
  champion: Champion,
  build: BuildConfig,
  prefixItemIds: string[],
  candidateItem: Item,
  slotLevel: number,
  slotDummy: TargetDummy,
  slotThreat: ThreatProfile,
  baseEval: EvaluationResult,
  items: Item[],
  runes: Rune[]
): { candidate: SlotCandidateWPA; cumulativeWpa: number } {
  const candEval = evaluateBuild(
    champion,
    slotLevel,
    { ...build, itemIds: [...prefixItemIds, candidateItem.id] },
    items,
    runes,
    slotDummy,
    slotThreat
  );

  const baseWpa = baseEval.wpa?.wpaPoints ?? 0;
  const candWpa = candEval.wpa?.wpaPoints ?? 0;
  const rawWpaDiff = candWpa - baseWpa;

  const burstDelta = Math.round((candEval.comboBurst - baseEval.comboBurst) * 10) / 10;
  const dpsDelta = Math.round((candEval.autoDps - baseEval.autoDps) * 10) / 10;
  const ehpDelta = Math.round((candEval.weightedEHP - baseEval.weightedEHP) * 10) / 10;

  const burstScore = burstDelta / Math.max(400, baseEval.comboBurst + 300);
  const dpsScore =
    (dpsDelta * 2.4 + (candEval.dotDps - baseEval.dotDps) * 3.0) /
    Math.max(400, baseEval.autoDps * 2.4 + 300);
  const hasteScore = (candEval.stats.abilityHaste - baseEval.stats.abilityHaste) / 50;
  const ehpScore = ehpDelta / Math.max(1200, baseEval.weightedEHP);
  const survivalBonus = candEval.survivesBurst && !baseEval.survivesBurst ? 0.6 : 0;

  const combatImpact = burstScore * 0.35 + dpsScore * 0.25 + hasteScore * 0.25;
  const survivalImpact = ehpScore * 0.45 + survivalBonus;
  const marginalWpa = Math.round((rawWpaDiff + combatImpact + survivalImpact) * 10) / 10;

  return {
    candidate: {
      itemId: candidateItem.id,
      itemName: candidateItem.name,
      marginalWpa,
      slotWinProb: 0,
      burstDelta,
      dpsDelta,
      ehpDelta,
      verdictTag: candEval.wpa?.verdictTag ?? "Balanced",
    },
    cumulativeWpa: candWpa,
  };
}

/**
 * Evaluates a build slot at a stage-appropriate champion level and target scaling,
 * returning each legal candidate item's marginal WPA and normalized slot win probability.
 */
export function computeSlotWPAAnalysis(
  champion: Champion,
  build: BuildConfig,
  slotIndex: number,
  items: Item[],
  runes: Rune[],
  dummy: TargetDummy,
  threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 },
  candidateItemIds?: string[]
): SlotWPABreakdown {
  const clampedSlot = Math.max(0, Math.min(5, Math.floor(slotIndex)));
  const spec = SLOT_STAGE_SPECS[clampedSlot];
  const stageEvalLevel = clampedSlot === 0 ? 7 : clampedSlot === 1 ? 10 : clampedSlot === 2 ? 12 : 15;
  const laneDummy = clampedSlot === 0
    ? { maxHP: 1250, bonusHP: 0, armor: 55, mr: 40 }
    : clampedSlot === 1
      ? { maxHP: 1850, bonusHP: 0, armor: 80, mr: 55 }
      : clampedSlot === 2
        ? { maxHP: 2250, bonusHP: 0, armor: 100, mr: 65 }
        : dummy;
  const syncedLane = threat.enemyLanerId && threat.enemyLaner?.id === threat.enemyLanerId ? dummy : laneDummy;
  const slotDummy: TargetDummy = clampedSlot < 3 ? syncedLane : dummy;
  const slotThreat: ThreatProfile = {
    ...threat,
    incomingBurst: Math.round((threat.incomingBurst ?? 3000) * spec.burst),
  };

  const itemMap = new Map(items.map((it) => [it.id, it]));
  const selectedItemId = build.itemIds[clampedSlot] ?? null;
  const prefixItemIds = build.itemIds.slice(0, clampedSlot).filter(Boolean);
  const otherEquippedItems = build.itemIds
    .filter((id, idx) => Boolean(id) && idx !== clampedSlot)
    .map((id) => itemMap.get(id))
    .filter((it): it is Item => Boolean(it));

  const baseEval = evaluateBuild(
    champion,
    stageEvalLevel,
    { ...build, itemIds: prefixItemIds },
    items,
    runes,
    slotDummy,
    slotThreat
  );
  const baseWpa = baseEval.wpa?.wpaPoints ?? 0;

  let rawPool: Item[];
  if (candidateItemIds && candidateItemIds.length > 0) {
    const seen = new Set<string>();
    rawPool = [];
    for (const id of candidateItemIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const found = itemMap.get(id);
      if (found) rawPool.push(found);
    }
  } else {
    const isBootSlot = clampedSlot === 5;
    rawPool = items.filter((it) => {
      if (it.englishVerified === false) return false;
      if (it.tier === "enchant" || it.tier === "component") return false;
      return isBootSlot ? isBootSlotItem(it) : !isBootSlotItem(it);
    });
  }

  const legalCandidates = rawPool.filter(
    (it) => getItemRestrictionReason(it, champion, otherEquippedItems) === null
  );

  const evaluated = legalCandidates.map((cand) =>
    evaluateCandidateAtSlot(
      champion,
      build,
      prefixItemIds,
      cand,
      stageEvalLevel,
      slotDummy,
      slotThreat,
      baseEval,
      items,
      runes
    )
  );

  evaluated.sort((a, b) => {
    const wpaDiff = b.candidate.marginalWpa - a.candidate.marginalWpa;
    if (Math.abs(wpaDiff) > 1e-9) return wpaDiff;
    const tieA = a.candidate.burstDelta + a.candidate.dpsDelta + a.candidate.ehpDelta * 0.1;
    const tieB = b.candidate.burstDelta + b.candidate.dpsDelta + b.candidate.ehpDelta * 0.1;
    if (Math.abs(tieB - tieA) > 1e-9) return tieB - tieA;
    return a.candidate.itemId.localeCompare(b.candidate.itemId);
  });

  const winProbs = normalizeSlotWinProbabilities(
    evaluated.map((entry) => entry.candidate.marginalWpa)
  );
  const candidates: SlotCandidateWPA[] = evaluated.map((entry, idx) => ({
    ...entry.candidate,
    slotWinProb: winProbs[idx] ?? 0,
  }));

  let selectedMarginalWpa = 0;
  let cumulativeWpa = baseWpa;
  if (selectedItemId) {
    const selectedIdx = evaluated.findIndex(
      (entry) => entry.candidate.itemId === selectedItemId
    );
    if (selectedIdx !== -1) {
      selectedMarginalWpa = candidates[selectedIdx].marginalWpa;
      cumulativeWpa = evaluated[selectedIdx].cumulativeWpa;
    } else {
      const selectedItem = itemMap.get(selectedItemId);
      if (selectedItem) {
        const direct = evaluateCandidateAtSlot(
          champion,
          build,
          prefixItemIds,
          selectedItem,
          stageEvalLevel,
          slotDummy,
          slotThreat,
          baseEval,
          items,
          runes
        );
        selectedMarginalWpa = direct.candidate.marginalWpa;
        cumulativeWpa = direct.cumulativeWpa;
      }
    }
  }

  return {
    slotIndex: clampedSlot,
    stageLabel: spec.stageLabel,
    level: spec.level,
    selectedItemId,
    selectedMarginalWpa,
    cumulativeWpa,
    candidates,
  };
}

export function getChampionLevelTable(champion: Champion): LevelStatRow[] {
  const rows: LevelStatRow[] = [];
  for (let level = 1; level <= 15; level++) {
    const mult = cumulativeGrowthMultiplier(level, champion.growthCurve);
    const rawStep =
      champion.growthCurve && champion.growthCurve.length >= level
        ? champion.growthCurve[level - 1]
        : level === 1
        ? 0
        : 1;
    const growthStep = rawStep > 10 ? rawStep / 10000 : rawStep;
    const bonusASPct =
      (champion.stats.attackSpeed.baseBonusPct ?? 0) +
      champion.stats.attackSpeed.perLevelPct * mult;
    const attackSpeed = Math.min(
      2.5,
      champion.stats.attackSpeed.base +
        champion.stats.attackSpeed.ratio * (bonusASPct / 100)
    );

    rows.push({
      level,
      growthStep,
      hp: champion.stats.hp.base + champion.stats.hp.perLevel * mult,
      mana: champion.stats.mana.base + champion.stats.mana.perLevel * mult,
      baseAD: champion.stats.ad.base + champion.stats.ad.perLevel * mult,
      armor: champion.stats.armor.base + champion.stats.armor.perLevel * mult,
      mr: champion.stats.mr.base + champion.stats.mr.perLevel * mult,
      attackSpeed,
    });
  }
  return rows;
}
