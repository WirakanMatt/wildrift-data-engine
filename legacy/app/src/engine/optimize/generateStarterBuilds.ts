import { analyzeChampionKit, evaluateBuild, inferChampionArchetype, isHybridChampion } from "../calculator";
import type { CalibrationProfile } from "../matchLog";
import type { Champion, ChampionArchetype, DraftRole, Item, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";
import { explainBuild } from "./explainBuild";
import { generateFlexPivots } from "./flexPivots";
import { MANA_BURN_ITEM_IDS, hasBonusResistAbilityScaling, isApBurstAssassin, isKitHybridCandidate, isManalessChampion, isSupportChampion } from "./idSets";
import { isBootItem } from "./itemPredicates";
import { coOptimizeKeystone } from "./keystoneCoOpt";
import { isItemAllowedForArchetype } from "./legality";
import { optimizeBuildMath } from "./mathBuild";
import { optimizeSingleBuild, resolveRuneSeed } from "./optimizeSingleBuild";
import { defaultRuneTemplate } from "./runeTemplate";
import type { BuildEngine, GeneratedStarterBuild, StrategyFocus } from "./strategyTypes";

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
  role?: DraftRole,
  options: { engine?: BuildEngine } = {}
): GeneratedStarterBuild[] {
  const engine = options.engine ?? "rules";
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

  const results = specs.map((spec): GeneratedStarterBuild => {
    if (engine === "math" && archetype !== "Enchanter") {
      const decision = optimizeBuildMath({
        champion,
        archetype,
        focus: spec.focus,
        corePool: nonBootPool,
        bootPool,
        allItems: items,
        allRunes: runes,
        target: spec.evalTarget,
        threat: safeThreat,
        seed: resolveRuneSeed(champion, archetype, spec.focus, isManaless, runes),
      });
      return {
        id: spec.id,
        label: spec.label,
        focus: spec.focus,
        archetype,
        description: spec.description,
        build: decision.build,
        evaluation: evaluateBuild(champion, 15, decision.build, items, runes, target, safeThreat, calibration),
        flexPivots: [],
        keystoneRanking: decision.ranking,
        closeCall: decision.closeCall,
      };
    }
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

    const ruleBuild = optimizeSingleBuild(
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
    // Keystone chosen by 2s/5s/10s window math, not the rule template (docs/engine-spec.md).
    // Items stay on the rule optimizer's build; see keystoneCoOpt.ts for why.
    const decision = coOptimizeKeystone(
      champion,
      archetype,
      spec.focus,
      ruleBuild,
      items,
      runes,
      target,
      safeThreat
    );
    const build = decision.build;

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
      keystoneRanking: decision.ranking,
      closeCall: decision.closeCall,
      keystoneEvidence: decision.evidence,
      observedGames: decision.observedGames,
    };
  });

  const standardIdx = results.findIndex((r) => r.focus === "Standard");
  const burstIdx = results.findIndex((r) => r.focus === "Burst");

  if (engine === "rules" && standardIdx !== -1 && burstIdx !== -1) {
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
