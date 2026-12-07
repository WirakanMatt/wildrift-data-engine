import { evaluateBuild, inferChampionArchetype } from "../calculator";
import { hasHybridComparison } from "../calc/hybrid";
import type { Champion, Item, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";
import { explainBuild } from "./explainBuild";
import { CRIT_DUELIST_ITEM_IDS, CRIT_SKIRMISHER_IDS, ENCHANTER_SUPPORT_IDS, JUGGERNAUT_FORBIDDEN_BOOT_IDS, JUGGERNAUT_FORBIDDEN_ITEM_IDS, MANA_BURN_ITEM_IDS, PURE_LETHALITY_IDS, isManalessChampion } from "./idSets";
import { isBootItem } from "./itemPredicates";
import { isBootAllowedForArchetype } from "./legality";
import { optimizeSingleBuild } from "./optimizeSingleBuild";
import type { HybridThreeWayComparison } from "./strategyTypes";

function isAdItem(it: Item): boolean {
  return (
    (it.stats.ad ?? 0) > 0 ||
    it.id === "terminus" ||
    (it.conversions ?? []).some((c) => c.to === "ad")
  );
}

export function isPureApItem(it: Item): boolean {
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
  if (!hasHybridComparison(champion)) return null;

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
