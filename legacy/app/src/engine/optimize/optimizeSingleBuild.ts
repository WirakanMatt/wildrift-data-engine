import { analyzeChampionKit, computeCounterTriangleContext, evaluateBuild, getLaneScenarioCode, isHybridChampion, selectLaneBootId } from "../calculator";
import type { CalibrationProfile } from "../matchLog";
import type { BuildConfig, Champion, ChampionArchetype, DraftRole, EvaluationResult, Item, MatchupAdvantage, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";
import { AD_ARTILLERY_SLOT1_IDS, AD_COMBO_DIVER_SLOT1_IDS, AP_DEFENSIVE_RESISTS_IDS, ARMOR_PEN_SHRED_IDS, BRUISER_SLOT_1_2_CORE_IDS, CRIT_SKIRMISHER_IDS, DEDICATED_DEFENSIVE_IDS, IMMOLATE_TANK_IDS, JUGGERNAUT_FORBIDDEN_BOOT_IDS, ON_HIT_MARKSMAN_IDS, SHEEN_CORE_IDS, TRUE_SLOT_1_SPIKE_IDS, WAVE1_ARMOR_PEN_CORE_IDS, WAVE1_DRAIN_BRUISER_IDS, WAVE1_ON_HIT_BRUISER_IDS, WAVE2_DOUBLE_CRIT_IDS, WAVE3_CRIT_CORE_IDS, WAVE4_BATTLEMAGE_CORE_IDS, WAVE4_BATTLEMAGE_IDS, WAVE4_BURN_CORE_IDS, WAVE4_BURN_ZONE_IDS, WAVE4_BURST_CORE_IDS, WAVE4_BURST_MAGE_IDS, WAVE5_SUPPORT_CORE_IDS, WAVE5_TANK_CORE_IDS, WAVE5_TANK_SUPPORT_IDS, WAVE6_ENCHANTER_CORE_IDS, ZERO_RESIST_PURE_HP_IDS, isAdArtilleryCaster, isAdComboCasterDiver, isApBurstAssassin, isBruiserSkirmisherOrWarden, isDoubleCritChampion, isMeleeBruiserFighterOrTank, isResistScalingWarden, isSnowballBootMode, isSpellWeavingCritCaster, supportQuestItemId } from "./idSets";
import { hasSplitPenConflict, isT3Boot } from "./itemPredicates";
import { isBootAllowedForArchetype, isCandidateAllowedAtSlot } from "./legality";
import { defaultRuneTemplate } from "./runeTemplate";
import { scoreEvaluation } from "./scoring";
import type { StrategyFocus } from "./strategyTypes";

export interface OptimizeCustomOptions {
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

/** Keystone seed and a minor rune page legal for the given rune catalog (template minors, Heuristic). */
export function resolveRuneSeed(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  isManaless: boolean,
  allRunes: Rune[],
  runeOverride?: OptimizeCustomOptions["runeOverride"]
): { keystoneId: string; keystoneStacks: number; runePage: RunePage } {
  const kitAnalysis = analyzeChampionKit(champion);
  const isMeleeHybrid = !champion.isRanged && isHybridChampion(champion);
  const options = { runeOverride };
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

  return { keystoneId, keystoneStacks, runePage };
}

/**
 * Rule-guided optimizer (default engine). Item legality and scoring encode
 * per-archetype and per-champion game knowledge (Heuristic); the calculator
 * that scores each candidate is Modeled. See docs/reliability-audit.md.
 */
export function optimizeSingleBuild(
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
  const { keystoneId, keystoneStacks, runePage } = resolveRuneSeed(champion, archetype, focus, isManaless, allRunes, options.runeOverride);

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
