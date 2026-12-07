import type { BuildConfig, Champion, EvaluationResult, Item, Rune, SlotCandidateWPA, SlotWPABreakdown, TargetDummy, ThreatProfile } from "../types";
import { evaluateBuild } from "./evaluateBuild";
import { getItemRestrictionReason } from "./itemRestrictions";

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
