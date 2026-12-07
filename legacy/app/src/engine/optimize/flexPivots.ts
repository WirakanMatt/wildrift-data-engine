import { evaluateBuild } from "../calculator";
import type { BuildConfig, Champion, ChampionArchetype, FlexPivot, Item, Rune, TargetDummy, ThreatProfile } from "../types";
import { isBootItem, isT3Boot } from "./itemPredicates";
import { isBootAllowedForArchetype, isItemAllowedForArchetype } from "./legality";
import type { GeneratedStarterBuild, StrategyFocus } from "./strategyTypes";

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

export function generateFlexPivots(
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
