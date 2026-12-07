export type DamageType = "physical" | "magic" | "true";

export interface StatGrowth {
  base: number;
  perLevel: number;
}

export interface AbilityScaling {
  totalAD?: number;
  bonusAD?: number;
  ap?: number;
  bonusHP?: number;
  maxHP?: number;
  bonusArmor?: number;
  bonusMR?: number;
  targetMaxHP?: number;
  targetBonusHP?: number;
  targetMissingHP?: number;
  /** Target missing-HP fraction added per 100 bonus AD (Ambessa R: 17.5% + 0.05% per bonus AD -> 0.05). */
  targetMissingHPPer100BonusAD?: number;
  /** Target missing-HP fraction added per 100 AP (Ambessa R). */
  targetMissingHPPer100AP?: number;
  /** Target max-HP fraction added per 100 total AD (e.g. Sett Q "1% + 0.01% per AD" -> 0.01). */
  targetMaxHPPer100AD?: number;
  /** Target max-HP fraction added per 100 bonus AD (e.g. Ambessa Q "4% + 0.04% bonus AD" -> 0.04). */
  targetMaxHPPer100BonusAD?: number;
  /** Target max-HP fraction added per 100 AP (e.g. Gwen passive "1% + 0.005% AP" -> 0.005). */
  targetMaxHPPer100AP?: number;
}

export interface Ability {
  id: string;
  name: string;
  damageType: DamageType;
  base: number[];
  scaling: AbilityScaling;
  cooldown: number[];
  hits: number;
  canCrit: boolean;
  triggersOnHit?: boolean;
  /** The missing-HP term counts HP already lost to this cast's own base damage (Measured on Ambessa R, 2026-12-06). */
  missingHPAfterBase?: boolean;
  /** Id of the ability this is an extra damage instance of (same cast, same cooldown), parsed from the tooltip. */
  partOf?: string;
  /**
   * Provenance: absent for hand-calibrated kits, "cn-7.3-tooltip" when parsed from Tencent CN 7.3 data,
   * "global-7.3-ingame" when verified against Global 7.3 in-game tooltips (Measured).
   */
  source?: string;
  parseNotes?: string[];
  /** Per-rank ratios from the in-game table; overrides `scaling[key]` at that rank. */
  scalingByRank?: Partial<Record<keyof AbilityScaling, number[]>>;
  selfShield?: {
    flat?: number;
    maxHpRatio?: number;
    bonusHpRatio?: number;
    ap?: number;
    bonusAD?: number;
  };
}

export interface ChampionPassive {
  attackSpeedPerAp?: number;
  bonusAttackSpeed?: number;
  onHitMagicBase?: number;
  onHitMagicPerLevel?: number;
  onHitMagicApRatio?: number;
  onHitEveryN?: number;
  /** On-hit magic base by ultimate rank (index 0 = rank 1); 0 until the ultimate is learned. Overrides onHitMagicBase / PerLevel. */
  onHitMagicByUltRank?: number[];
  bonusPctMagicPen?: number;
  physicalAbilityVamp?: number;
}

export interface ChampionPassiveInfo extends ChampionPassive {
  id: string;
  name: string;
  icon?: string;
  description: string;
  scalingSummary?: string;
  mechanics?: {
    critToAbilityDamageRatio?: number;    // e.g. Smolder Dragon Practice: 0.75 (+75% Q dmg at 100% crit)
    doubleCritChance?: boolean;           // e.g. Yasuo / Yone
    bonusHpToApRatio?: number;            // e.g. Vladimir
    apToBonusHpRatio?: number;            // e.g. Vladimir
    manaToApRatio?: number;               // e.g. Ryze
    bonusHpToAdRatio?: number;            // e.g. Pyke
    targetMaxHpProcPct?: number;          // e.g. K'Sante Dauntless Instinct / Vayne W
    allOutBonusResistMaxHpRatio?: number; // e.g. K'Sante All Out bonus Armor+MR -> % target max HP
    innateArmorPenPct?: number;           // e.g. Darius E / Pantheon R
    innateArmorPenPctByUltRank?: number[];
    /** Ability vamp by ultimate rank (index 0 = rank 1); 0 until the ultimate is learned. Replaces the flat physicalAbilityVamp. */
    abilityVampByUltRank?: number[];
    /**
     * Cast-granted empowered attacks (Ambessa Feint, Measured 2026-12-06): every cast of a listed ability adds
     * `stacksByAbility[id]` stacks (up to maxStacks, each lasting durationSeconds); the next auto attack consumes
     * one and deals bonus physical damage = base + perLevel x (level - 1) + bonusADRatio x bonus AD.
     */
    feint?: { base: number; perLevel: number; bonusADRatio: number; maxStacks: number; durationSeconds: number; attackSpeedBonus: number; stacksByAbility: Record<string, number> };
    innateMagicPenPct?: number;           // e.g. Mordekaiser E
  };
}

export interface ChampionKitAnalysis {
  playstyleTag: string;           // e.g. "Spell-Weaving Crit Caster", "Resist-Scaling Warden", "AP/On-Hit Juggernaut", "AD-Combo Caster Diver"
  summary: string;                // Plain-English explanation of what the champion's Passive + Q/W/E/R scales with
  abilityCasterWeight: number;    // 0..1
  autoAttackWeight: number;       // 0..1
  sheenAffinity: number;          // 0..1
  critAffinity: number;           // 0..1
  onHitAffinity: number;          // 0..1
  resistScalingWeight: number;    // 0..1
  hpScalingWeight: number;        // 0..1
  burnAffinity: number;           // 0..1
  needsAttackSpeed: boolean;
  synergyTags: string[];          // e.g. ["Spellblade Weaving", "Crit-Scaling Q", "Bonus Armor/MR Ratios"]
  trapTags: string[];             // e.g. ["Avoid Pure HP without Resists", "Avoid Attack Speed / On-Hit"]
}

export interface ChampionKitPassive {
  /** Bonus Attack Speed % per 100 AP (e.g. Volibear: 20% AS per 100 AP at 5 stacks) */
  apToAttackSpeedPer100AP?: number;
  /** Flat Bonus Attack Speed % when kit passive is stacked (e.g. Volibear: 25%) */
  baseStackedAttackSpeedPct?: number;
  /** On-hit magic damage per auto at max passive stacks */
  onHitMagic?: { min: number; max: number; apRatio: number };
  /** Combat self-shield (e.g. Volibear E: 14% maxHP + 75% AP) */
  selfShield?: { maxHpRatio?: number; bonusHpRatio?: number; apRatio?: number; flat?: number };
}

export interface Champion {
  /** Basic ability ids in max-first order; ranks follow skillOrderRanks. Absent: even spread (Estimated). */
  skillOrder?: string[];
  /** Attack range in game units (Heuristic: 175 melee; owner to confirm ranged values). */
  attackRange?: number;
  /** True when the kit has a dash, leap, blink, pull or charge that closes distance at once (Heuristic). */
  gapCloser?: boolean;
  rangeSource?: string;
  /** Level at which each rank of a basic ability is learned (Heuristic from community guides, or Measured). Takes priority over skillOrder. */
  skillSchedule?: { q?: number[]; w?: number[]; e?: number[]; r?: number[] };
  skillScheduleSource?: string;
  id: string;
  cnHeroId?: string;
  name: string;
  cnName?: string;
  englishVerified?: boolean;
  role?: string;
  championClass?: ChampionClass;
  subclass?: ChampionSubclass;
  critDamageModifier?: number;
  upcoming?: boolean;
  archetype?: string;
  damageProfile?: { physical: number; magic: number; true: number };
  rangeType?: "melee" | "ranged";
  isRanged: boolean;
  moveSpeed?: number;
  avatar?: string;
  roles?: string[];
  stats: {
    hp: StatGrowth;
    mana: StatGrowth;
    ad: StatGrowth;
    armor: StatGrowth;
    mr: StatGrowth;
    attackSpeed: {
      base: number;
      ratio: number;
      baseBonusPct?: number;
      perLevelPct: number;
    };
  };
  growthCurve?: number[];
  passive?: ChampionPassiveInfo;
  kitPassive?: ChampionKitPassive;
  abilities: Ability[];
  /** Has an immobilizing hard CC in its kit (Heuristic, from CN tooltip keywords). Gates Ice Overlord. */
  hardCC?: boolean;
  /** Slots ("passive", "q", "w", "e", "r") with an unconditional hard CC on champions (Heuristic, CN tooltip keywords). */
  hardCCSlots?: string[];
  /** Slots whose only hard CC needs a condition ("if": wall, both sides, dash hit) (Heuristic, CN tooltip keywords). */
  conditionalCCSlots?: string[];
  rawSkills?: Array<{
    spellKey: string;
    name: string;
    description: string;
    cooldown: string | number[];
    cost: string | number[];
    icon?: string;
  }>;
  cnRankStats?: {
    winRate: number;
    pickRate: number;
    banRate: number;
    statDate: string;
  } | null;
}

export interface ItemStats {
  ad?: number;
  ap?: number;
  hp?: number;
  mana?: number;
  armor?: number;
  mr?: number;
  attackSpeedPct?: number;
  moveSpeedPct?: number;
  abilityHaste?: number;
  critChance?: number;
  bonusCritMultiplier?: number;
  flatArmorPen?: number;
  percentArmorPen?: number;
  percentArmorReduction?: number;
  flatMagicPen?: number;
  percentMagicPen?: number;
  percentMagicReduction?: number;
  tenacity?: number;
  vamp?: number;
  healShieldPower?: number;
}

export type ChampionClass =
  | "Controller"
  | "Fighter"
  | "Mage"
  | "Marksman"
  | "Slayer"
  | "Tank"
  | "Specialist";

export type ChampionSubclass =
  | "Enchanter"
  | "Catcher"
  | "Juggernaut"
  | "Diver"
  | "Burst"
  | "Battlemage"
  | "Artillery"
  | "Marksman"
  | "Assassin"
  | "Skirmisher"
  | "Vanguard"
  | "Warden"
  | "Specialist";

export type ChampionArchetype =
  | "Enchanter"
  | "VanguardTank"
  | "ADFighter"
  | "APBruiser"
  | "ADAssassin"
  | "CritMarksman"
  | "APMage";

export type ItemPassive =
  | { type: "giantSlayer"; maxBonusPct: number; capBonusHP: number }
  | { type: "damageAmp"; pct: number }
  | { type: "abilityDamageAmp"; pct: number } // Spear of Shojin: raises ability and passive damage only, not auto attacks (CN tooltip)
  | { type: "targetMaxHpPhysicalProc"; pct: number }
  | { type: "spellbladeMaxHp"; meleePct: number; rangedPct: number }
  | { type: "guaranteedFirstAutoCrit" }
  | { type: "apMultiplier"; pct: number }
  | { type: "bonusHpToAp"; pct: number }
  | { type: "bonusHpToAd"; pct: number }
  | { type: "bonusAdPctOfBaseAd"; pct: number } // Sterak's Gage Might (CN tooltip: 50% of base AD as bonus AD)
  | { type: "critDamage"; bonusMultiplier: number }
  | { type: "resistMultiplier"; pct: number; bonusTenacity?: number }
  | { type: "twinguardBonusResists"; pct: number; tenacity?: number }
  | {
      type: "spellbladeAp";
      baseAdMult: number;
      apRatio: number;
      doubleOnHit?: boolean;
      healPctOfDmg?: number;
      healBonusHpPct?: number;
      healApRatio?: number;
    }
  | { type: "auraHealMaxManaPct"; pctPerSec: number }
  | { type: "bonusAllyHealFlat"; amount: number }
  | { type: "linkedHealShieldPct"; pct: number }
  | { type: "onHitMagic"; flat: number; apRatio?: number; adRatio?: number }
  | { type: "onHitAdaptive"; flat: number; adRatio: number; apRatio: number }
  | { type: "onHitTargetCurrentHpPhysical"; meleePct: number; rangedPct: number }
  | { type: "terminusStacks"; armorMrBonus: number; penPct: number; onHitMagic: number }
  | { type: "stoneplateShield"; flat?: number; bonusHpPct?: number; maxHpPct?: number }
  | {
      type: "activeBurst";
      flat: number;
      bonusAD?: number;
      baseAdMult?: number;
      totalAdMult?: number;
      ap?: number;
      damageType: DamageType;
    }
  | { type: "allyShieldActive"; flat: number; bonusHpRatio?: number; apRatio?: number }
  | {
      type: "burnDot";
      baseDps?: number;
      apDpsRatio?: number;
      targetMaxHpPerSec?: number;
      durationSec: number;
      apPctPerTarget?: number;
      flatMrReduction?: number;
      ultHaste?: number;
    }
  | {
      type: "immolateAura";
      baseDpsMin: number;
      baseDpsMax: number;
      bonusHpDpsRatio: number;
    }
  | {
      type: "drainAura";
      intervalSec: number;
      bonusHpRatio: number;
      healMult: number;
    };

export interface StatConversion {
  from: "maxMana" | "bonusHP";
  to: "ad" | "ap" | "healShieldPower";
  ratio: number;
}

export interface Item {
  id: string;
  name: string;
  cost: number;
  category?: string;
  tier?: "completed" | "boots" | "enchant" | "component";
  englishVerified?: boolean;
  icon?: string;
  description?: string;
  englishDescription?: string;
  uniqueGroups: string[];
  stats: ItemStats;
  utilityTags?: string[];
  passives?: ItemPassive[];
  conversions?: StatConversion[];
  meleePreferred?: boolean;
  rangedOnly?: boolean;
  meleeOnly?: boolean;
  teamImpactBonus?: number;
}

export type SupportQuestItemId =
  | "bulwark_of_the_mountain"
  | "black_mist_scythe"
  | "talisman_of_ascension";

export type RuneTree = "Domination" | "Precision" | "Resolve" | "Sorcery";

export interface RunePage {
  primaryTree: RuneTree;
  primaryRow1: string;
  primaryRow2: string;
  primaryRow3: string;
  secondaryTree: RuneTree;
  secondaryRune: string;
}

export interface Rune {
  id: string;
  cnRuneId?: string;
  name: string;
  slot: "keystone" | "minor";
  tree?: string;
  row?: 1 | 2 | 3;
  icon?: string;
  description?: string;
  maxStacks: number;
  perStackAdaptiveAD?: { min: number; max: number };
  perStackAdaptiveAP?: { min: number; max: number };
  atMaxStacksDamageAmp?: { melee: number; ranged: number };
  atMaxStacksOmnivamp?: { melee: number; ranged: number };
  bonusTrueDamagePct?: number;
  perStackAttackSpeedPct?: { melee: number; ranged: number };
  onHitMaxStackDamage?: {
    meleeMin: number;
    meleeMax: number;
    rangedMin: number;
    rangedMax: number;
  };
  energizedAttackSpeedPct?: number;
  procDamage?: {
    min: number;
    max: number;
    perStack?: number;
    bonusAD?: number;
    ap?: number;
    bonusHP?: number;
    damageType?: DamageType;
  };
  bonusAbilityHaste?: number;
  graspMaxHpPct?: number;
  bonusResistFlat?: number;
}

export interface TargetDummy {
  maxHP: number;
  /** Fraction of max HP already missing when the cast lands. Default 0.5 (Heuristic) when absent; Practice Tool dummy at full HP = 0. */
  missingHPPct?: number;
  bonusHP: number;
  armor: number;
  mr: number;
}

export interface ThreatProfile {
  label?: string;
  physicalShare?: number;
  magicShare: number;
  incomingBurst: number;
  enemyArmorPenPct?: number;
  enemyMagicPenPct?: number;
  enemyComposition?: "Balanced" | "HeavyFrontline" | "DiveAssassin" | "PokeKite";
  hasHeavyHealing?: boolean;
  hasHeavyShields?: boolean;
  hasCritCarries?: boolean;
  hasPercentHpShred?: boolean;
  enemyLanerId?: string;
  enemyLaner?: Pick<Champion, "id" | "subclass"> & { magicShare: number };
  laneState?: LaneMatchupState;
  matchupEdge?: MatchupAdvantage;
  liveGameState?: LiveGameState;
}

export type LaneMatchupState = "Advantaged" | "Even" | "Countered";
export type MatchupAdvantage = "Advantaged" | "Even" | "Countered";
// Ahead/Even remain accepted for saved builds and older callers; new UI writes
// the single positive state as EvenOrAhead.
export type LiveGameState = "EvenOrAhead" | "Behind" | "Ahead" | "Even";

export type MatchupLane = "Solo" | "Jungle" | "Mid" | "Duo" | "Support";
export interface MatchupEntry { championId: string; name: string; subclass: string; winRateDelta: number; reason: string; }
export interface ChampionRoleMatchups {
  championId: string; name: string; lane: MatchupLane; championClass: string; subclass: string;
  hardCounters: MatchupEntry[]; evenMatchups: MatchupEntry[]; advantageousMatchups: MatchupEntry[];
}
export interface WildRiftMatchupDatabase {
  game: "wild_rift"; patch: string; totalChampions: number; totalRoleProfiles: number; totalMatchupEntries: number;
  roles: Record<MatchupLane, Record<string, ChampionRoleMatchups>>;
}

export interface BuildPurchaseStep {
  stepNumber: number;
  phase:
    | "Starter & First Recall (500g-1000g)"
    | "Component Bridge (1100g-1300g)"
    | "Boot Spike"
    | "Core Item 1"
    | "Core Item 2"
    | "Core Item 3"
    | "Situational Slot 4"
    | "Capstone Slot 5";
  itemName: string;
  itemId?: string;
  goldCost: number;
  ehpGainPct: number;
  damageGainPct: number;
  reason: string;
}

export interface LanePurchasePlan {
  scenarioCode:
    | "ADVANTAGED_AHEAD"
    | "ADVANTAGED_BEHIND"
    | "COUNTERED_AHEAD"
    | "COUNTERED_BEHIND"
    | "EVEN_MATCHUP";
  scenarioTitle: string;
  scenarioSummary: string;
  firstRecallComparison: {
    optionA: { name: string; cost: number; ehpGainPct: number; dmgGainPct: number; verdict: string };
    optionB: { name: string; cost: number; ehpGainPct: number; dmgGainPct: number; verdict: string };
    winner: string;
  };
  steps: BuildPurchaseStep[];
}

export interface BuildConfig {
  itemIds: string[];
  keystoneId: string;
  keystoneStacks: number;
  minorRuneIds?: string[];
  runePage?: RunePage;
}

export type BenchmarkSource = "Our App" | "Engine baseline" | "WildRiftFire" | "WildRiftCore" | "WR-META" | "Wild Legends" | "Custom";

export interface BuildPreset {
  id: string;
  championId: string;
  source: BenchmarkSource;
  label: string;
  patch: string;
  build: BuildConfig;
}

export interface ComputedStats {
  totalGold: number;
  maxHP: number;
  bonusHP: number;
  maxMana: number;
  baseAD: number;
  bonusAD: number;
  totalAD: number;
  ap: number;
  armor: number;
  bonusArmor?: number;
  mr: number;
  bonusMR?: number;
  attackSpeed: number;
  abilityHaste: number;
  cdrPct: number;
  critChance: number;
  critMultiplier: number;
  flatArmorPen: number;
  percentArmorPen: number;
  percentArmorReduction: number;
  flatMagicPen: number;
  percentMagicPen: number;
  percentMagicReduction: number;
  flatMagicReduction?: number;
  tenacity: number;
  vamp: number;
  /** Part of `vamp` that only applies to physical ability damage (e.g. Rhaast). Included in `vamp` for the legacy window math. */
  abilityVamp: number;
  healShieldPower: number;
  utilityTags: string[];
  warnings: string[];
}

export type WPAVerdictTag =
  | "Core Spike"
  | "High-WPA Counter"
  | "Balanced"
  | "Win-More / Greed";

export interface SimulatedWPASummary {
  baselineWinProb: number;
  postBuildWinProb: number;
  wpaPoints: number;
  verdictTag: WPAVerdictTag;
}

export interface SlotCandidateWPA {
  itemId: string;
  itemName: string;
  marginalWpa: number;
  slotWinProb: number;
  burstDelta: number;
  dpsDelta: number;
  ehpDelta: number;
  verdictTag: WPAVerdictTag;
}

export interface SlotWPABreakdown {
  slotIndex: number;
  stageLabel: string;
  level: number;
  selectedItemId: string | null;
  selectedMarginalWpa: number;
  cumulativeWpa: number;
  candidates: SlotCandidateWPA[];
}

export interface EvaluationResult {
  stats: ComputedStats;
  archetype: ChampionArchetype;
  avgAutoDamage: number;
  autoDps: number;
  dotDps: number;
  dotBurstContribution: number;
  /** On-hit damage already added to comboBurst (the simulator deals it per auto instead). */
  onHitComboContribution: number;
  onHitPerAuto: number;
  /** Mitigated extra damage of one cast-empowered attack (Ambessa Feint); 0 for champions without one. */
  feintBonusDamage: number;
  comboBurst: number;
  effectivePhysicalHP: number;
  effectiveMagicHP: number;
  weightedEHP: number;
  selfShield: number;
  hpAfterEnemyBurst: number;
  survivesBurst: boolean;
  burstPer1kGold: number;
  ehpPer1kGold: number;
  healShieldRotation: number;
  healShieldPerSec: number;
  allyHealingAndShielding: number;
  effectiveCombatHealing: number;
  projected20MinDamage: number;
  directProcDamage: number;
  statMultiplierDamage: number;
  mitigationPct: number;
  roleImpactGrade: "S+" | "S" | "A" | "B";
  roleBenchmarkSummary: string;
  peelScore: number;
  teamImpactScore: number;
  abilityBreakdown: Array<{ id?: string; name: string; damage: number; cooldown: number; /** Cooldown before ability haste. */ baseCooldown?: number; /** Live missing-HP data for the fight simulator (only abilities with a missing-HP term). */ missing?: { fixedDamage: number; rate: number; factor: number; afterBase: boolean; fixedDealt: number } }>;
  wpa?: SimulatedWPASummary;
  calibrationApplied?: { bucket: string; multiplier: number; sampleSize: number };
}

export interface LevelStatRow {
  level: number;
  growthStep: number;
  hp: number;
  mana: number;
  baseAD: number;
  armor: number;
  mr: number;
  attackSpeed: number;
}

export interface CNMetaRankRow {
  championId: string;
  cnHeroId: string;
  name: string;
  avatar: string;
  class?: string;
  subclass?: string;
  lane: string;
  rankTier: string;
  winRate: number;
  pickRate: number;
  banRate: number;
  tier: "S+" | "S" | "A" | "B" | "C" | string;
  statDate: string;
}

export interface CNMetaRanksPayload {
  patch: string;
  updatedAt: string;
  rows: CNMetaRankRow[];
}

export interface BuildExplanation {
  headline: string;
  coreSynergy: string;
  threatAdaptation: string;
  powerCurveNote: string;
  runeSynergy: string;
  keyTakeaways: string[];
}

export interface FlexPivot {
  slotIndex: 3 | 4 | 5;
  scenarioLabel: string;
  itemId: string;
  itemName: string;
  wpaDeltaPct: number;
  reason: string;
}

export interface SlotUpgradeSuggestion {
  slotIndex: number;
  currentItemId: string;
  currentItemName: string;
  recommendedItemId: string;
  recommendedItemName: string;
  wpaGain: number;
  slotWinProb: number;
  reason: string;
}

export interface UserBuildAnalysis {
  grade: "S" | "A" | "B" | "C";
  score: number;
  wpaPoints: number;
  wpaVsOptimal: number;
  strengths: string[];
  issues: string[];
  slotUpgrades: SlotUpgradeSuggestion[];
}

export interface StarterBuildOption {
  id: string;
  label: string;
  focus: "Standard" | "Burst" | "SustainedDPS" | "Survivability";
  archetype: ChampionArchetype;
  description: string;
  build: BuildConfig;
  evaluation: EvaluationResult;
  explanation?: BuildExplanation;
}

export type DraftRole = "Solo" | "Jungle" | "Mid" | "Duo" | "Support";

export type CompArchetype =
  | "Front-to-Back"
  | "Dive"
  | "Poke / Siege"
  | "Pick / Catch"
  | "Split-Push";

export interface ChampionDraftVector {
  championId: string;
  roles: DraftRole[];
  archetypes: CompArchetype[];
  early: number;
  mid: number;
  late: number;
  adShare: number;
  apShare: number;
  engage: number;
  peel: number;
  frontline: number;
  waveclear: number;
  mobility: number;
  hasHeavyHealing: boolean;
}

export interface TeamDraftEvaluation {
  resilience: { closingAhead: number; stallingBehind: number; flippingBehind: number };
  dominantArchetype: CompArchetype;
  secondaryArchetype: CompArchetype | null;
  earlyScore: number;
  midScore: number;
  lateScore: number;
  physicalPct: number;
  magicPct: number;
  totals: {
    engage: number;
    peel: number;
    frontline: number;
    waveclear: number;
    mobility: number;
  };
  gapAlerts: string[];
  strengths: string[];
  derivedThreatProfile: ThreatProfile;
}

export interface DraftPickRecommendation {
  factors: { allyFit: number; compCounter: number; laneCounter: number; meta: number };
  champion: Champion;
  totalScore: number;
  gapFillScore: number;
  synergyScore: number;
  counterScore: number;
  allySynergyScore: number;
  allyReasons: string[];
  enemyCounterScore: number;
  enemyReasons: string[];
  metaScore: number;
  cnWinRate?: number;
  cnTier?: string;
  reasons: string[];
  winProbDeltaPct: number;
  impactTags: string[];
  laneMatchup?: { bucket: "hardCounter" | "even" | "advantageous" | "unlisted"; winRateDelta: number; reason: string };
}

export interface DraftCompRadar {
  physicalMagicBalance: number;
  frontlineDurability: number;
  hardCcAndEngage: number;
  sustainedDps: number;
  scalingTempo: number;
}

export interface DraftMatchupSummary {
  ally: TeamDraftEvaluation;
  enemy: TeamDraftEvaluation;
  triangleAdvantage: "Ally" | "Enemy" | "Even";
  gamePlan: string;
  aheadPlan: string;
  behindPlan: string;
  recommendations: DraftPickRecommendation[];
  blueWinProbPct: number;
  redWinProbPct: number;
  compRadar: { blue: DraftCompRadar; red: DraftCompRadar };
}
